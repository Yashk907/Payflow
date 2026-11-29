import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("idempotency_keys", (t) => {
    t.uuid("merchant_id").notNullable().references("id").inTable("merchants");
    t.text("key").notNullable();
    t.text("request_hash").notNullable();
    t.text("status").notNullable().defaultTo("in_progress");
    t.integer("response_code");
    t.jsonb("response_body");
    // an in_progress key can be taken over once this passes (worker crashed)
    t.timestamp("locked_until").notNullable();
    t.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
    // keys are scoped per merchant; the PK is what makes the claim atomic
    t.primary(["merchant_id", "key"]);
  });
  await knex.raw(
    `ALTER TABLE idempotency_keys ADD CONSTRAINT idempotency_status_valid CHECK (status IN ('in_progress','completed'))`,
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable("idempotency_keys");
}
