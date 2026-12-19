import { randomUUID } from "node:crypto";

import type { Consultation, ConsultationStatus } from "@/lib/consultations/types";

/**
 * In-memory stand-in for the Supabase query builder used by the consultation
 * Route Handlers. It executes only the operations those handlers use
 * (select/filter/order/range with optional exact count, insert, update and the
 * `consume_rate_limit` RPC) and records every call so tests can assert on
 * filters, ordering and payloads without a running PostgREST.
 */

type FakeDbError = {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

type Filter = { column: string; op: "eq" | "neq"; value: string };
type Order = { column: string; ascending: boolean };

type RecordedCall = {
  operation: "select" | "insert" | "update";
  payload?: Record<string, unknown>;
  filters: Filter[];
  orders: Order[];
  range?: { from: number; to: number };
  selectColumns?: string;
  countRequested?: "exact" | null;
  headRequested?: boolean;
  cardinality: "many" | "single" | "maybeSingle";
};

type FakeResult = {
  data: unknown;
  error: FakeDbError | null;
  count?: number | null;
};

type RpcOutcome = { data: unknown; error: FakeDbError | null };

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function createFakeConsultationsDb(initialRows: Consultation[] = []) {
  const rows: Consultation[] = initialRows.map(clone);
  const calls: RecordedCall[] = [];
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const errors: {
    select?: FakeDbError;
    lookup?: FakeDbError;
    count?: FakeDbError;
    insert?: FakeDbError;
    update?: FakeDbError;
  } = {};
  const rpcOutcomes: Record<string, RpcOutcome> = {};
  const idempotencyKeys = new Map<string, string>();
  let forceEmptyUpdate = false;

  const settingsRow = {
    id: true,
    time_zone: "Australia/Melbourne",
    open_time: "08:00:00",
    close_time: "20:00:00",
    open_weekdays: [1, 2, 3, 4, 5, 6],
    min_notice_minutes: 60,
    max_horizon_days: 180,
    default_duration_minutes: 60,
    min_duration_minutes: 30,
    max_duration_minutes: 120,
    slot_step_minutes: 15,
  };

  class Query {
    private operation: "select" | "insert" | "update" | null = null;
    private payload?: Record<string, unknown>;
    private filters: Filter[] = [];
    private orders: Order[] = [];
    private rangeBounds?: { from: number; to: number };
    private selectColumns?: string;
    private countRequested: "exact" | null = null;
    private headRequested = false;
    private cardinality: "many" | "single" | "maybeSingle" = "many";

    select(
      columns = "*",
      options?: {
        count?: "exact" | "planned" | "estimated" | null;
        head?: boolean;
      },
    ) {
      if (!this.operation) this.operation = "select";
      this.selectColumns = columns;
      this.countRequested = options?.count === "exact" ? "exact" : null;
      this.headRequested = options?.head === true;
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
      this.orders.push({ column, ascending: options?.ascending !== false });
      return this;
    }

    range(from: number, to: number) {
      this.rangeBounds = { from, to };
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

    private finish(resultRows: Consultation[], count: number | null = null): FakeResult {
      if (this.cardinality === "many") {
        return { data: resultRows.map(clone), error: null, count };
      }

      if (this.cardinality === "maybeSingle") {
        return {
          data: resultRows[0] ? clone(resultRows[0]) : null,
          error: null,
          count,
        };
      }

      if (resultRows.length !== 1) {
        return {
          data: null,
          error: {
            code: "PGRST116",
            message: "JSON object requested, multiple (or no) rows returned",
          },
          count,
        };
      }

      return { data: clone(resultRows[0]), error: null, count };
    }

    private async execute(): Promise<FakeResult> {
      const operation = this.operation ?? "select";
      calls.push({
        operation,
        payload: this.payload ? clone(this.payload) : undefined,
        filters: this.filters.map((filter) => ({ ...filter })),
        orders: this.orders.map((order) => ({ ...order })),
        range: this.rangeBounds ? { ...this.rangeBounds } : undefined,
        selectColumns: this.selectColumns,
        countRequested: this.countRequested,
        headRequested: this.headRequested,
        cardinality: this.cardinality,
      });

      if (operation === "select") {
        const error =
          this.selectColumns === "*" ? errors.select : errors.lookup;
        if (error) return { data: null, error };

        let result = rows.filter((row) => this.matches(row));
        if (this.orders.length > 0) {
          result = [...result].sort((a, b) => {
            for (const { column, ascending } of this.orders) {
              const left = String(a[column as keyof Consultation]);
              const right = String(b[column as keyof Consultation]);
              if (left === right) continue;
              return (left < right ? -1 : 1) * (ascending ? 1 : -1);
            }
            return 0;
          });
        }
        const total = result.length;

        if (this.headRequested) {
          if (errors.count) return { data: null, error: errors.count };
          return {
            data: null,
            error: null,
            count: this.countRequested === "exact" ? total : null,
          };
        }

        if (this.rangeBounds) {
          // Mirrors PostgREST: a range starting at or past the end of the
          // result set (with a non-zero offset) fails with 416 / PGRST103.
          if (this.rangeBounds.from > 0 && this.rangeBounds.from >= total) {
            return {
              data: null,
              error: {
                code: "PGRST103",
                message: "Requested range not satisfiable",
                details: `An offset of ${this.rangeBounds.from} was requested, but there are only ${total} rows.`,
              },
            };
          }
          result = result.slice(this.rangeBounds.from, this.rangeBounds.to + 1);
        }
        return this.finish(result, this.countRequested === "exact" ? total : null);
      }

      if (operation === "insert") {
        if (errors.insert) return { data: null, error: errors.insert };

        const payload = this.payload ?? {};
        const timestamp = new Date().toISOString();
        const scheduledAt = payload.scheduled_at as string;
        const duration =
          (payload.duration_minutes as number | undefined) ?? 60;
        const endsAt =
          (payload.ends_at as string | undefined) ??
          new Date(Date.parse(scheduledAt) + duration * 60_000).toISOString();
        const assignedTutorId =
          (payload.assigned_tutor_id as string | null | undefined) ?? null;
        const row: Consultation = {
          id: (payload.id as string | undefined) ?? randomUUID(),
          student_id: payload.student_id as string,
          first_name: payload.first_name as string,
          last_name: payload.last_name as string,
          reason: payload.reason as string,
          scheduled_at: scheduledAt,
          ends_at: endsAt,
          time_zone:
            (payload.time_zone as string | undefined) ?? "Australia/Melbourne",
          duration_minutes: duration,
          status: (payload.status as ConsultationStatus | undefined) ?? "scheduled",
          assigned_tutor_id: assignedTutorId,
          assigned_at:
            assignedTutorId === null
              ? null
              : ((payload.assigned_at as string | undefined) ?? timestamp),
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
        select(
          columns = "*",
          options?: {
            count?: "exact" | "planned" | "estimated" | null;
            head?: boolean;
          },
        ) {
          return new Query().select(columns, options);
        },
        insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
          return new Query().insert(payload);
        },
        update(payload: Record<string, unknown>) {
          return new Query().update(payload);
        },
      };
    },
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      rpcCalls.push({ fn, args: { ...args } });
      const outcome = rpcOutcomes[fn];
      if (outcome) return outcome;
      if (fn === "consume_rate_limit") return { data: true, error: null };
      if (fn === "get_scheduling_settings") {
        return { data: settingsRow, error: null };
      }
      if (fn === "get_idempotent_booking") {
        const key = String(args.p_key ?? "");
        const consultationId = idempotencyKeys.get(key);
        const row = consultationId
          ? rows.find((candidate) => candidate.id === consultationId)
          : undefined;
        return { data: row ? [clone(row)] : [], error: null };
      }
      if (fn === "remember_booking_idempotency_key") {
        const key = String(args.p_key ?? "");
        const consultationId = String(args.p_consultation_id ?? "");
        if (!idempotencyKeys.has(key)) idempotencyKeys.set(key, consultationId);
        return { data: true, error: null };
      }
      return {
        data: null,
        error: { message: `Unexpected RPC in fake Supabase client: ${fn}` },
      };
    },
  };

  return {
    client,
    rows,
    calls,
    rpcCalls,
    errors,
    /** Overrides the next (and later) result of an RPC, e.g. consume_rate_limit. */
    setRpcOutcome(fn: string, outcome: Partial<RpcOutcome>) {
      rpcOutcomes[fn] = {
        data: outcome.data ?? null,
        error: outcome.error ?? null,
      };
    },
    forceEmptyUpdate() {
      forceEmptyUpdate = true;
    },
  };
}
