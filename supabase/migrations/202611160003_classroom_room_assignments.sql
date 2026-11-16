-- Global, school-scoped classroom room rosters.
-- A room with no roster remains open for backward compatibility. Once a teacher
-- assigns learners, only assigned active learners may obtain a room token.
CREATE TABLE IF NOT EXISTS public.classroom_room_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  room_code text NOT NULL CHECK (room_code ~ '^[a-z0-9-]{3,48}$'),
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT classroom_room_assignments_unique_member UNIQUE (school_id, room_code, member_id)
);

CREATE INDEX IF NOT EXISTS classroom_room_assignments_room_idx
  ON public.classroom_room_assignments (school_id, room_code);
CREATE INDEX IF NOT EXISTS classroom_room_assignments_member_idx
  ON public.classroom_room_assignments (member_id, school_id);

ALTER TABLE public.classroom_room_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.classroom_room_assignments FROM anon, authenticated;
GRANT ALL ON public.classroom_room_assignments TO service_role;

COMMENT ON TABLE public.classroom_room_assignments IS
  'Teacher-managed learner roster for Live Studio rooms; all reads and writes are mediated by the authenticated classroom-room-members Edge Function.';

NOTIFY pgrst, 'reload schema';
