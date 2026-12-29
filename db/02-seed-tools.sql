\connect gateway

INSERT INTO tools (name, version, description, input_schema, region, backend_url, idempotent, timeout_ms) VALUES
(
    'query_orders', '1.0.0',
    'Read-only lookup of customer orders, newest first. Optionally filter by status.',
    '{
        "type": "object",
        "properties": {
            "status": { "type": "string", "enum": ["processing", "delivered", "refunded"] },
            "limit": { "type": "integer", "minimum": 1, "maximum": 50 }
        },
        "additionalProperties": false
    }',
    'us', 'http://backends:4000/orders/query', true, 3000
),
(
    'get_shipping_quote', '1.0.0',
    'Get a shipping price and delivery estimate from the shipping service.',
    '{
        "type": "object",
        "properties": {
            "country": { "type": "string", "pattern": "^[A-Z]{2}$", "description": "ISO 3166-1 alpha-2 code" },
            "weight_kg": { "type": "number", "exclusiveMinimum": 0, "maximum": 70 }
        },
        "required": ["country", "weight_kg"],
        "additionalProperties": false
    }',
    'us', 'http://backends:4000/shipping/quote', true, 2000
),
(
    'refund_order', '1.0.0',
    'Refund a delivered order: checks eligibility, records the refund and updates the order.',
    '{
        "type": "object",
        "properties": {
            "order_id": { "type": "integer", "minimum": 1 },
            "reason": { "type": "string", "minLength": 3, "maxLength": 200 }
        },
        "required": ["order_id", "reason"],
        "additionalProperties": false
    }',
    'eu', 'http://backends:4000/workflows/refund', false, 5000
);
