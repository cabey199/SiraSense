CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name varchar(120) NOT NULL,
  email varchar(255) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'CITIZEN' CHECK (role IN ('CITIZEN', 'ADMINISTRATOR', 'SUPER_ADMIN')),
  trust_score numeric(5,2) NOT NULL DEFAULT 50 CHECK (trust_score BETWEEN 0 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hazards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_number varchar(32) NOT NULL UNIQUE,
  title varchar(160) NOT NULL,
  category varchar(40) NOT NULL CHECK (category IN ('POTHOLE', 'FLOODED_ROAD', 'OPEN_MANHOLE', 'DAMAGED_SIDEWALK', 'MISSING_SIGN', 'UNSAFE_CROSSING')),
  description text NOT NULL,
  severity varchar(12) NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  severity_val integer NOT NULL CHECK (severity_val IN (25, 50, 75, 100)),
  urgency_val integer NOT NULL CHECK (urgency_val BETWEEN 0 AND 100),
  confirmations_count integer NOT NULL DEFAULT 0 CHECK (confirmations_count >= 0),
  proximity_score integer NOT NULL DEFAULT 50 CHECK (proximity_score IN (50, 100)),
  priority_score numeric(5,2) NOT NULL DEFAULT 0 CHECK (priority_score BETWEEN 0 AND 100),
  status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED')),
  location geography(Point, 4326) NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN 8.8000 AND 9.1500),
  longitude double precision NOT NULL CHECK (longitude BETWEEN 38.6500 AND 38.9000),
  sub_city varchar(80) NOT NULL,
  woreda varchar(80),
  landmark varchar(160),
  report_count integer NOT NULL DEFAULT 1 CHECK (report_count > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hazard_id uuid REFERENCES hazards(id) ON DELETE SET NULL,
  reported_by uuid NOT NULL REFERENCES users(id),
  title varchar(160) NOT NULL,
  description text NOT NULL,
  category varchar(40) NOT NULL,
  severity varchar(12) NOT NULL,
  urgency_val integer NOT NULL CHECK (urgency_val BETWEEN 0 AND 100),
  submitted_location geography(Point, 4326) NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  gps_accuracy_meters double precision,
  screening_status varchar(20) NOT NULL DEFAULT 'NORMAL' CHECK (screening_status IN ('NORMAL', 'NEEDS_REVIEW', 'LIKELY_DUPLICATE', 'POTENTIAL_SPAM', 'REJECTED')),
  screening_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  screening_reason text,
  verification_status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED')),
  screened_at timestamptz,
  screened_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  original_name varchar(255) NOT NULL,
  mime_type varchar(80) NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  exif_metadata jsonb,
  exif_check_status varchar(20) NOT NULL DEFAULT 'NOT_CHECKED' CHECK (exif_check_status IN ('NOT_CHECKED', 'CONSISTENT', 'REVIEW')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hazard_id uuid NOT NULL REFERENCES hazards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hazard_id, user_id)
);

CREATE TABLE IF NOT EXISTS sensitive_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(160) NOT NULL,
  facility_type varchar(40) NOT NULL,
  location geography(Point, 4326) NOT NULL,
  buffer_radius_meters integer NOT NULL DEFAULT 200 CHECK (buffer_radius_meters > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_duplicates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_report_id uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  candidate_report_id uuid NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  distance_meters numeric(8,2) NOT NULL CHECK (distance_meters >= 0),
  match_status varchar(20) NOT NULL DEFAULT 'CANDIDATE' CHECK (match_status IN ('CANDIDATE', 'CONFIRMED_MERGE', 'DISTINCT_INCIDENT')),
  detected_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES users(id),
  reviewed_at timestamptz,
  review_note text,
  UNIQUE (source_report_id, candidate_report_id),
  CHECK (source_report_id <> candidate_report_id)
);

CREATE TABLE IF NOT EXISTS report_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hazard_id uuid NOT NULL REFERENCES hazards(id) ON DELETE CASCADE,
  previous_status varchar(20),
  new_status varchar(20) NOT NULL,
  changed_by uuid REFERENCES users(id),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hazard_id uuid REFERENCES hazards(id) ON DELETE SET NULL,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id),
  action varchar(80) NOT NULL,
  target_type varchar(80) NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address inet,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key varchar(80) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hazards_location_gist ON hazards USING gist (location);
CREATE INDEX IF NOT EXISTS idx_facilities_location_gist ON sensitive_facilities USING gist (location);
CREATE INDEX IF NOT EXISTS idx_hazards_status_priority ON hazards (status, priority_score DESC);
CREATE INDEX IF NOT EXISTS idx_hazards_category ON hazards (category);
CREATE INDEX IF NOT EXISTS idx_reports_hazard ON reports (hazard_id);
CREATE INDEX IF NOT EXISTS idx_reports_screening ON reports (screening_status, created_at DESC);

INSERT INTO system_settings (key, value) VALUES
  ('duplicate_radius_meters', '25'::jsonb),
  ('confirmation_reference_max', '50'::jsonb),
  ('priority_weights', '{"severity":0.35,"urgency":0.20,"community":0.25,"proximity":0.20}'::jsonb)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION normalize_confirmations(confirmations integer, reference_max integer DEFAULT 50)
RETURNS numeric(5,2) LANGUAGE sql IMMUTABLE AS $$
  SELECT ROUND((50 + 50 * LN(1 + LEAST(GREATEST(confirmations, 0), reference_max)) / LN(1 + reference_max))::numeric, 2);
$$;

CREATE OR REPLACE FUNCTION calculate_priority(severity_value integer, urgency integer, confirmations integer, proximity integer)
RETURNS numeric(5,2) LANGUAGE sql IMMUTABLE AS $$
  SELECT ROUND((severity_value * 0.35 + urgency * 0.20 + normalize_confirmations(confirmations) * 0.25 + proximity * 0.20)::numeric, 2);
$$;
