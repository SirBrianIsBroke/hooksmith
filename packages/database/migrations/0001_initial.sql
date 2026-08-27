CREATE TYPE endpoint_status AS ENUM ('active', 'paused');
CREATE TYPE event_status AS ENUM ('received', 'queued', 'delivered', 'failed');
CREATE TYPE delivery_status AS ENUM ('queued', 'processing', 'delivered', 'failed');

CREATE TABLE endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  provider text NOT NULL,
  secret_ciphertext text NOT NULL,
  target_url text NOT NULL,
  status endpoint_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id uuid NOT NULL REFERENCES endpoints(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  event_type text NOT NULL,
  provider text NOT NULL,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  status event_status NOT NULL DEFAULT 'received',
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX events_endpoint_external_id_unique ON events(endpoint_id, external_id);
CREATE INDEX events_received_at_index ON events(received_at);

CREATE TABLE deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  target_url text NOT NULL,
  status delivery_status NOT NULL DEFAULT 'queued',
  attempt_count integer NOT NULL DEFAULT 0,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX deliveries_event_id_index ON deliveries(event_id);
CREATE INDEX deliveries_status_index ON deliveries(status);

CREATE TABLE delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  status_code integer,
  duration_ms integer NOT NULL,
  error text,
  response_body text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX delivery_attempts_delivery_id_index ON delivery_attempts(delivery_id);
