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
      audit_events: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: number;
          metadata: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: never;
          metadata?: NonNullable<Json>;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: never;
          metadata?: NonNullable<Json>;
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
      consultation_handoffs: {
        Row: {
          consultation_id: string;
          created_at: string;
          id: string;
          note: string | null;
          reason: string;
          requested_by: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          resolved_to_tutor_id: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          consultation_id: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          reason?: string;
          requested_by?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          resolved_to_tutor_id?: string | null;
          status?: string;
        };
        Update: {
          consultation_id?: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          reason?: string;
          requested_by?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          resolved_to_tutor_id?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "consultation_handoffs_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consultation_handoffs_resolved_to_tutor_id_fkey";
            columns: ["resolved_to_tutor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      consultation_notes: {
        Row: {
          author_id: string;
          body: string;
          consultation_id: string;
          created_at: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          consultation_id: string;
          created_at?: string;
          id?: string;
          updated_at?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          consultation_id?: string;
          created_at?: string;
          id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "consultation_notes_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
        ];
      };
      consultations: {
        Row: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
          assigned_at?: string | null;
          assigned_tutor_id?: string | null;
          created_at?: string;
          duration_minutes?: number;
          ends_at?: string;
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
          assigned_at?: string | null;
          assigned_tutor_id?: string | null;
          created_at?: string;
          duration_minutes?: number;
          ends_at?: string;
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
            foreignKeyName: "consultations_assigned_tutor_id_fkey";
            columns: ["assigned_tutor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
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
      notification_outbox: {
        Row: {
          attempts: number;
          channel: string;
          created_at: string;
          id: number;
          last_error: string | null;
          next_attempt_at: string;
          notification_id: string | null;
          payload: NonNullable<Json>;
          recipient_email: string | null;
          recipient_user_id: string;
          sent_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          channel?: string;
          created_at?: string;
          id?: never;
          last_error?: string | null;
          next_attempt_at?: string;
          notification_id?: string | null;
          payload?: NonNullable<Json>;
          recipient_email?: string | null;
          recipient_user_id: string;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          attempts?: number;
          channel?: string;
          created_at?: string;
          id?: never;
          last_error?: string | null;
          next_attempt_at?: string;
          notification_id?: string | null;
          payload?: NonNullable<Json>;
          recipient_email?: string | null;
          recipient_user_id?: string;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_outbox_notification_id_fkey";
            columns: ["notification_id"];
            isOneToOne: false;
            referencedRelation: "notifications";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          consultation_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          consultation_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string;
          consultation_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_consultation_id_fkey";
            columns: ["consultation_id"];
            isOneToOne: false;
            referencedRelation: "consultations";
            referencedColumns: ["id"];
          },
        ];
      };
      permissions: {
        Row: {
          code: string;
          created_at: string;
          description: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          description: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string;
          id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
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
      role_permissions: {
        Row: {
          permission_code: string;
          role_code: string;
        };
        ComputedFields: never;
        Insert: {
          permission_code: string;
          role_code: string;
        };
        Update: {
          permission_code?: string;
          role_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_code_fkey";
            columns: ["permission_code"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "role_permissions_role_code_fkey";
            columns: ["role_code"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["code"];
          },
        ];
      };
      roles: {
        Row: {
          code: string;
          created_at: string;
          description: string;
          label: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          description?: string;
          label: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string;
          label?: string;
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
      tutor_availability_rules: {
        Row: {
          created_at: string;
          effective_from: string;
          effective_to: string | null;
          end_local: string;
          id: string;
          start_local: string;
          tutor_id: string;
          updated_at: string;
          weekday: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          effective_from?: string;
          effective_to?: string | null;
          end_local: string;
          id?: string;
          start_local: string;
          tutor_id: string;
          updated_at?: string;
          weekday: number;
        };
        Update: {
          created_at?: string;
          effective_from?: string;
          effective_to?: string | null;
          end_local?: string;
          id?: string;
          start_local?: string;
          tutor_id?: string;
          updated_at?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_availability_rules_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_profiles: {
        Row: {
          created_at: string;
          is_active: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          is_active?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          is_active?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_time_off: {
        Row: {
          created_at: string;
          ends_at: string;
          id: string;
          kind: string;
          note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          starts_at: string;
          status: string;
          tutor_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at: string;
          id?: string;
          kind?: string;
          note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          starts_at: string;
          status?: string;
          tutor_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          starts_at?: string;
          status?: string;
          tutor_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_time_off_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          granted_at: string;
          granted_by: string | null;
          role_code: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          granted_at?: string;
          granted_by?: string | null;
          role_code: string;
          user_id: string;
        };
        Update: {
          granted_at?: string;
          granted_by?: string | null;
          role_code?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_role_code_fkey";
            columns: ["role_code"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["code"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_consultation_note: {
        Args: { p_body: string; p_consultation_id: string };
        Returns: string;
      };
      admin_create_tutor_leave: {
        Args: {
          p_ends_at: string;
          p_kind?: string;
          p_note?: string;
          p_starts_at: string;
          p_tutor_id: string;
        };
        Returns: string;
      };
      admin_list_people: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_set_display_name: {
        Args: { p_display_name: string; p_user_id: string };
        Returns: undefined;
      };
      admin_set_tutor_active: {
        Args: { p_active: boolean; p_user_id: string };
        Returns: undefined;
      };
      cancel_consultation: {
        Args: { p_consultation_id: string };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      cancel_tutor_leave: { Args: { p_leave_id: string }; Returns: undefined };
      consultation_status_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cancelled: number;
          completed: number;
          no_show: number;
          scheduled: number;
          total: number;
        }[];
      };
      consume_rate_limit: { Args: { p_action: string }; Returns: boolean };
      flag_tutor_future_sessions: { Args: { p_note: string; p_tutor_id: string }; Returns: number };
      get_cover_queue: {
        Args: Record<PropertyKey, never>;
        Returns: {
          assigned_tutor_id: string;
          assigned_tutor_name: string;
          consultation_id: string;
          duration_minutes: number;
          ends_at: string;
          handoff_created_at: string;
          handoff_id: string;
          note: string;
          reason: string;
          scheduled_at: string;
          student_name: string;
          time_zone: string;
        }[];
      };
      get_idempotent_booking: {
        Args: { p_key: string };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
      get_my_access: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_availability: { Args: Record<PropertyKey, never>; Returns: Json };
      get_reassignment_candidates: {
        Args: { p_consultation_id: string };
        Returns: {
          display_name: string;
          eligible: boolean;
          tutor_id: string;
          unavailable_reason: string;
        }[];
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
      get_team_schedule: {
        Args: { p_from: string; p_to: string; p_tutor_id?: string };
        Returns: Json;
      };
      get_tutor_schedule: { Args: { p_from: string; p_to: string }; Returns: Json };
      grant_role: { Args: { p_role_code: string; p_user_id: string }; Returns: undefined };
      has_permission: { Args: { p_permission: string }; Returns: boolean };
      has_role: { Args: { p_role: string }; Returns: boolean };
      is_active_tutor: { Args: { p_user_id: string }; Returns: boolean };
      list_audit_events: { Args: { p_limit?: number; p_offset?: number }; Returns: Json };
      list_bookable_tutors: { Args: Record<PropertyKey, never>; Returns: Json };
      list_leave_requests: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          ends_at: string;
          id: string;
          kind: string;
          note: string;
          reviewed_at: string;
          reviewed_by_email: string;
          starts_at: string;
          status: string;
          tutor_email: string;
          tutor_id: string;
          tutor_name: string;
        }[];
      };
      list_my_time_off: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          ends_at: string;
          id: string;
          kind: string;
          note: string;
          reviewed_at: string;
          starts_at: string;
          status: string;
        }[];
      };
      list_student_consultations: {
        Args: { p_limit?: number; p_offset?: number };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
      list_tutors: {
        Args: Record<PropertyKey, never>;
        Returns: {
          display_name: string;
          is_active: boolean;
          user_id: string;
        }[];
      };
      mark_notifications_read: { Args: Record<PropertyKey, never>; Returns: number };
      notify_permission_holders: {
        Args: {
          p_body: string;
          p_consultation_id?: string;
          p_exclude_user?: string;
          p_kind: string;
          p_permission: string;
          p_title: string;
        };
        Returns: undefined;
      };
      notify_user: {
        Args: {
          p_body: string;
          p_consultation_id?: string;
          p_kind: string;
          p_title: string;
          p_user_id: string;
        };
        Returns: undefined;
      };
      open_cover_requests_for_leave: {
        Args: { p_ends_at: string; p_note: string; p_starts_at: string; p_tutor_id: string };
        Returns: number;
      };
      reassign_consultation: {
        Args: { p_consultation_id: string; p_reason?: string; p_to_tutor_id: string };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      record_consultation_outcome: {
        Args: {
          p_consultation_id: string;
          p_status: Database["public"]["Enums"]["consultation_status"];
        };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      remember_booking_idempotency_key: {
        Args: { p_consultation_id: string; p_key: string };
        Returns: boolean;
      };
      replace_my_availability: { Args: { p_rules: Json }; Returns: undefined };
      request_consultation_cover: {
        Args: { p_consultation_id: string; p_note?: string };
        Returns: string;
      };
      request_tutor_leave: {
        Args: { p_ends_at: string; p_kind?: string; p_note?: string; p_starts_at: string };
        Returns: string;
      };
      reschedule_consultation: {
        Args: { p_consultation_id: string; p_scheduled_at: string; p_time_zone: string };
        Returns: {
          assigned_at: string | null;
          assigned_tutor_id: string | null;
          created_at: string;
          duration_minutes: number;
          ends_at: string;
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
        SetofOptions: {
          from: "*";
          to: "consultations";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      review_tutor_leave: { Args: { p_decision: string; p_leave_id: string }; Returns: undefined };
      revoke_role: { Args: { p_role_code: string; p_user_id: string }; Returns: undefined };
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
          no_show: number;
          scheduled: number;
          total: number;
        }[];
      };
      tutor_covers_interval: {
        Args: { p_end: string; p_start: string; p_tutor_id: string };
        Returns: boolean;
      };
      tutor_has_conflict: {
        Args: {
          p_end: string;
          p_exclude_consultation?: string;
          p_start: string;
          p_tutor_id: string;
        };
        Returns: boolean;
      };
      update_scheduling_settings: {
        Args: {
          p_close_time: string;
          p_default_duration_minutes: number;
          p_max_duration_minutes: number;
          p_max_horizon_days: number;
          p_min_duration_minutes: number;
          p_min_notice_minutes: number;
          p_open_time: string;
          p_open_weekdays: number[];
          p_slot_step_minutes: number;
          p_time_zone: string;
        };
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
      write_audit_event: {
        Args: { p_action: string; p_entity_id: string; p_entity_type: string; p_metadata?: Json };
        Returns: undefined;
      };
    };
    Enums: {
      consultation_status: "scheduled" | "completed" | "cancelled" | "no_show";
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
      consultation_status: ["scheduled", "completed", "cancelled", "no_show"],
    },
  },
} as const;
