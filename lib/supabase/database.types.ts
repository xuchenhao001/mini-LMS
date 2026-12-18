// Mirrors supabase/migrations/20261218000000_init_mini_lms.sql.
// Regenerate from a running local stack with `pnpm db:types` after changing
// the schema; this checked-in copy keeps the app type-safe before the first
// `supabase start` and in CI without Docker.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.0";
  };
  public: {
    Tables: {
      consultations: {
        Row: {
          created_at: string;
          first_name: string;
          id: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          first_name: string;
          id?: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status?: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          first_name?: string;
          id?: string;
          last_name?: string;
          reason?: string;
          scheduled_at?: string;
          status?: Database["public"]["Enums"]["consultation_status"];
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "consultations_student_id_fkey";
            columns: ["student_id"];
            isOneRelation: false;
            referencedColumns: ["id"];
            referencedRelation: "profiles";
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["user_role"];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_admin: {
        Args: never;
        Returns: boolean;
      };
    };
    Enums: {
      consultation_status: "scheduled" | "completed" | "cancelled";
      user_role: "student" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
