export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      assistant_feedback: {
        Row: {
          citation_slugs: string[];
          created_at: string;
          id: string;
          mode: string;
          rating: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          citation_slugs?: string[];
          created_at?: string;
          id?: string;
          mode: string;
          rating: number;
          user_id: string;
        };
        Update: {
          citation_slugs?: string[];
          created_at?: string;
          id?: string;
          mode?: string;
          rating?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      booking_idempotency_keys: {
        Row: {
          consultation_id: string;
          created_at: string;
          key: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          consultation_id: string;
          created_at?: string;
          key: string;
          user_id: string;
        };
        Update: {
          consultation_id?: string;
          created_at?: string;
          key?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "booking_idempotency_keys_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
        ];
      };
      consultations: {
        Row: {
          created_at: string;
          duration_minutes: number;
          first_name: string;
          id: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          time_zone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_minutes?: number;
          first_name: string;
          id?: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status?: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          time_zone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          duration_minutes?: number;
          first_name?: string;
          id?: string;
          last_name?: string;
          reason?: string;
          scheduled_at?: string;
          status?: Database["public"]["Enums"]["consultation_status"];
          student_id?: string;
          time_zone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "consultations_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_chunks: {
        Row: {
          chunk_index: number;
          content: string;
          doc_id: string;
          id: string;
          tsv: unknown;
        };
        ComputedFields: never;
        Insert: {
          chunk_index?: number;
          content: string;
          doc_id: string;
          id?: string;
          tsv?: never;
        };
        Update: {
          chunk_index?: number;
          content?: string;
          doc_id?: string;
          id?: string;
          tsv?: never;
        };
        Relationships: [
          {
            foreignKeyName: "knowledge_chunks_doc_id_fkey";
            columns: ["doc_id"];
            isOneToOne: false;
            referencedRelation: "knowledge_docs";
            referencedColumns: ["id"];
          },
        ];
      };
      knowledge_docs: {
        Row: {
          created_at: string;
          id: string;
          keywords: string[];
          last_reviewed: string;
          slug: string;
          source: string;
          title: string;
          topic: string;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          keywords?: string[];
          last_reviewed?: string;
          slug: string;
          source: string;
          title: string;
          topic: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          keywords?: string[];
          last_reviewed?: string;
          slug?: string;
          source?: string;
          title?: string;
          topic?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["user_role"];
          updated_at: string;
        };
        ComputedFields: never;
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
      rate_limit_windows: {
        Row: {
          action: string;
          hits: number;
          user_id: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          hits?: number;
          user_id: string;
          window_start: string;
        };
        Update: {
          action?: string;
          hits?: number;
          user_id?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      scheduling_settings: {
        Row: {
          close_time: string;
          default_duration_minutes: number;
          id: boolean;
          max_duration_minutes: number;
          max_horizon_days: number;
          min_duration_minutes: number;
          min_notice_minutes: number;
          open_time: string;
          open_weekdays: number[];
          slot_step_minutes: number;
          time_zone: string;
        };
        ComputedFields: never;
        Insert: {
          close_time?: string;
          default_duration_minutes?: number;
          id?: boolean;
          max_duration_minutes?: number;
          max_horizon_days?: number;
          min_duration_minutes?: number;
          min_notice_minutes?: number;
          open_time?: string;
          open_weekdays?: number[];
          slot_step_minutes?: number;
          time_zone?: string;
        };
        Update: {
          close_time?: string;
          default_duration_minutes?: number;
          id?: boolean;
          max_duration_minutes?: number;
          max_horizon_days?: number;
          min_duration_minutes?: number;
          min_notice_minutes?: number;
          open_time?: string;
          open_weekdays?: number[];
          slot_step_minutes?: number;
          time_zone?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      consultation_status_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled: number;
          completed: number;
          scheduled: number;
          total: number;
        }[];
      };
      consume_rate_limit: { Args: { p_action: string }; Returns: boolean };
      get_idempotent_booking: {
        Args: { p_key: string };
        Returns: {
          created_at: string;
          duration_minutes: number;
          first_name: string;
          id: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          time_zone: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      get_scheduling_settings: {
        Args: Record<PropertyKey, never>;
        Returns: {
          close_time: string;
          default_duration_minutes: number;
          id: boolean;
          max_duration_minutes: number;
          max_horizon_days: number;
          min_duration_minutes: number;
          min_notice_minutes: number;
          open_time: string;
          open_weekdays: number[];
          slot_step_minutes: number;
          time_zone: string;
        };
        SetofOptions: {
          from: "*";
          to: "scheduling_settings";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      list_student_consultations: {
        Args: { p_limit?: number; p_offset?: number };
        Returns: {
          created_at: string;
          duration_minutes: number;
          first_name: string;
          id: string;
          last_name: string;
          reason: string;
          scheduled_at: string;
          status: Database["public"]["Enums"]["consultation_status"];
          student_id: string;
          time_zone: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      remember_booking_idempotency_key: {
        Args: { p_consultation_id: string; p_key: string };
        Returns: boolean;
      };
      search_knowledge_chunks: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          chunk_id: string;
          content: string;
          doc_id: string;
          last_reviewed: string;
          rank: number;
          slug: string;
          source: string;
          title: string;
          topic: string;
          url: string;
        }[];
      };
      student_consultation_status_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled: number;
          completed: number;
          scheduled: number;
          total: number;
        }[];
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

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      consultation_status: ["scheduled", "completed", "cancelled"],
      user_role: ["student", "admin"],
    },
  },
} as const;
