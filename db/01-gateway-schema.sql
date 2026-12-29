CREATE DATABASE gateway;
CREATE ROLE gateway LOGIN PASSWORD 'gateway';

\connect gateway

CREATE TABLE tools (
    name         text    NOT NULL,
    version      text    NOT NULL,
    description  text    NOT NULL,
    input_schema jsonb   NOT NULL,
    region       text    NOT NULL,
    backend_url  text    NOT NULL,
    idempotent   boolean NOT NULL DEFAULT false,
    timeout_ms   integer NOT NULL DEFAULT 5000 CHECK (timeout_ms > 0),
    enabled      boolean NOT NULL DEFAULT true,
    PRIMARY KEY (name, version)
);

-- MCP tool names are unique, so only one version of a tool is live at a time.
CREATE UNIQUE INDEX tools_one_live_version ON tools (name) WHERE enabled;

CREATE TABLE audit_log (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at   timestamptz NOT NULL DEFAULT now(),
    trace_id     text NOT NULL,
    outcome      text NOT NULL CHECK (outcome IN ('allow', 'deny', 'error')),
    agent        text,
    tool         text,
    tool_version text,
    region       text,
    error_code   text,
    message      text,
    attempts     integer,
    duration_ms  integer
);

CREATE INDEX audit_log_trace_id ON audit_log (trace_id);

-- The gateway can read the registry and append to the audit log, nothing else.
GRANT SELECT ON tools TO gateway;
GRANT INSERT ON audit_log TO gateway;
