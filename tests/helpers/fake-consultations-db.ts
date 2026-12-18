import { randomUUID } from "node:crypto";

import type { Consultation, ConsultationStatus } from "@/lib/consultations/types";

/**
 * In-memory stand-in for the Supabase query builder used by the consultation
 * Route Handlers. It executes only the operations those handlers use and
 * records every call so tests can assert on filters and payloads without a
 * running PostgREST.
 */

type FakeDbError = {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

type Filter = { column: string; op: "eq" | "neq"; value: string };

type RecordedCall = {
  operation: "select" | "insert" | "update";
  payload?: Record<string, unknown>;
  filters: Filter[];
  order?: { column: string; ascending: boolean };
  selectColumns?: string;
  cardinality: "many" | "single" | "maybeSingle";
};

type FakeResult = {
  data: unknown;
  error: FakeDbError | null;
};

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function createFakeConsultationsDb(initialRows: Consultation[] = []) {
  const rows: Consultation[] = initialRows.map(clone);
  const calls: RecordedCall[] = [];
  const errors: {
    select?: FakeDbError;
    lookup?: FakeDbError;
    insert?: FakeDbError;
    update?: FakeDbError;
  } = {};
  let forceEmptyUpdate = false;

  class Query {
    private operation: "select" | "insert" | "update" | null = null;
    private payload?: Record<string, unknown>;
    private filters: Filter[] = [];
    private orderBy?: { column: string; ascending: boolean };
    private selectColumns?: string;
    private cardinality: "many" | "single" | "maybeSingle" = "many";

    select(columns = "*") {
      if (!this.operation) this.operation = "select";
      this.selectColumns = columns;
      return this;
    }

    insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
      this.operation = "insert";
      this.payload = Array.isArray(payload) ? payload[0] : payload;
      return this;
    }

    update(payload: Record<string, unknown>) {
      this.operation = "update";
      this.payload = payload;
      return this;
    }

    order(column: string, options?: { ascending?: boolean }) {
      this.orderBy = { column, ascending: options?.ascending !== false };
      return this;
    }

    eq(column: string, value: unknown) {
      this.filters.push({ column, op: "eq", value: String(value) });
      return this;
    }

    neq(column: string, value: unknown) {
      this.filters.push({ column, op: "neq", value: String(value) });
      return this;
    }

    single() {
      this.cardinality = "single";
      return this;
    }

    maybeSingle() {
      this.cardinality = "maybeSingle";
      return this;
    }

    then<TResult1 = FakeResult, TResult2 = never>(
      onFulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
      onRejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ): Promise<TResult1 | TResult2> {
      return this.execute().then(onFulfilled ?? undefined, onRejected ?? undefined);
    }

    private matches(row: Consultation): boolean {
      return this.filters.every(({ column, op, value }) => {
        const current = String(row[column as keyof Consultation]);
        return op === "eq" ? current === value : current !== value;
      });
    }

    private finish(resultRows: Consultation[]): FakeResult {
      if (this.cardinality === "many") {
        return { data: resultRows.map(clone), error: null };
      }

      if (this.cardinality === "maybeSingle") {
        return { data: resultRows[0] ? clone(resultRows[0]) : null, error: null };
      }

      if (resultRows.length !== 1) {
        return {
          data: null,
          error: {
            code: "PGRST116",
            message: "JSON object requested, multiple (or no) rows returned",
          },
        };
      }

      return { data: clone(resultRows[0]), error: null };
    }

    private async execute(): Promise<FakeResult> {
      const operation = this.operation ?? "select";
      calls.push({
        operation,
        payload: this.payload ? clone(this.payload) : undefined,
        filters: this.filters.map((filter) => ({ ...filter })),
        order: this.orderBy ? { ...this.orderBy } : undefined,
        selectColumns: this.selectColumns,
        cardinality: this.cardinality,
      });

      if (operation === "select") {
        const error =
          this.selectColumns === "*" ? errors.select : errors.lookup;
        if (error) return { data: null, error };

        let result = rows.filter((row) => this.matches(row));
        if (this.orderBy) {
          const { column, ascending } = this.orderBy;
          result = [...result].sort((a, b) => {
            const left = String(a[column as keyof Consultation]);
            const right = String(b[column as keyof Consultation]);
            if (left === right) return 0;
            return (left < right ? -1 : 1) * (ascending ? 1 : -1);
          });
        }
        return this.finish(result);
      }

      if (operation === "insert") {
        if (errors.insert) return { data: null, error: errors.insert };

        const payload = this.payload ?? {};
        const timestamp = new Date().toISOString();
        const row: Consultation = {
          id: (payload.id as string | undefined) ?? randomUUID(),
          student_id: payload.student_id as string,
          first_name: payload.first_name as string,
          last_name: payload.last_name as string,
          reason: payload.reason as string,
          scheduled_at: payload.scheduled_at as string,
          status: (payload.status as ConsultationStatus | undefined) ?? "scheduled",
          created_at: (payload.created_at as string | undefined) ?? timestamp,
          updated_at: (payload.updated_at as string | undefined) ?? timestamp,
        };
        rows.push(row);
        return this.finish([row]);
      }

      if (errors.update) return { data: null, error: errors.update };

      const matching = forceEmptyUpdate
        ? []
        : rows.filter((row) => this.matches(row));
      const updated: Consultation[] = [];

      for (const row of matching) {
        Object.assign(row, this.payload, { updated_at: new Date().toISOString() });
        updated.push(row);
      }

      return this.finish(updated);
    }
  }

  const client = {
    from(table: string) {
      if (table !== "consultations") {
        throw new Error(`Unexpected table in fake Supabase client: ${table}`);
      }

      return {
        select(columns = "*") {
          return new Query().select(columns);
        },
        insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
          return new Query().insert(payload);
        },
        update(payload: Record<string, unknown>) {
          return new Query().update(payload);
        },
      };
    },
  };

  return {
    client,
    rows,
    calls,
    errors,
    forceEmptyUpdate() {
      forceEmptyUpdate = true;
    },
  };
}
