-- Flyway runs each V<n>__*.sql file once, in order, and records it in flyway_schema_history.
-- To change the schema later, add V2__..., never edit this file.
CREATE TABLE notes (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title           VARCHAR(200)  NOT NULL,
    content         VARCHAR(5000),
    attachment_key  VARCHAR(500),
    attachment_name VARCHAR(255),
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    version         BIGINT        NOT NULL DEFAULT 0
);

CREATE INDEX idx_notes_created_at ON notes (created_at);
