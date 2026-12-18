import type { ConsultationStatus, UserRole } from "@/lib/consultations/types";

export const CONSULTATION_STATUS_LABELS: Record<ConsultationStatus, string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  student: "Student",
  admin: "Admin",
};
