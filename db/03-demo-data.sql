-- Data owned by the demo backends. The gateway has no access to it.
CREATE DATABASE demo;
CREATE ROLE demo_reader LOGIN PASSWORD 'demo_reader';
CREATE ROLE demo_writer LOGIN PASSWORD 'demo_writer';

\connect demo

CREATE TABLE orders (
    id          integer PRIMARY KEY,
    customer    text        NOT NULL,
    status      text        NOT NULL,
    total_cents integer     NOT NULL,
    created_at  timestamptz NOT NULL
);

CREATE TABLE refunds (
    id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id     integer     NOT NULL UNIQUE REFERENCES orders (id),
    amount_cents integer     NOT NULL,
    reason       text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO orders VALUES
    (1001, 'Ada',    'delivered',  4599,  '2026-11-02T10:00:00Z'),
    (1002, 'Grace',  'delivered',  12900, '2026-11-09T15:30:00Z'),
    (1003, 'Edsger', 'processing', 2350,  '2026-11-20T08:45:00Z'),
    (1004, 'Barbara','delivered',  8800,  '2026-11-21T12:10:00Z'),
    (1005, 'Alan',   'processing', 640,   '2026-12-01T19:05:00Z');

GRANT SELECT ON orders TO demo_reader;
GRANT SELECT, UPDATE ON orders TO demo_writer;
GRANT SELECT, INSERT ON refunds TO demo_writer;
