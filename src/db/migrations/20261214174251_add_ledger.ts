import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("ledger_account", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    t.uuid("owner_id").references("id").inTable("merchants");
    t.enu("type", [
      "gateway_holding",
      "merchant",
      "platform_fees",
    ]).notNullable();
    t.string("currency").defaultTo("INR").notNullable();
    t.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("ledger_transactions", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    t.enu("type", ["payment", "refund", "settlement"]).notNullable();
    t.enu("status", ["pending", "posted", "failed"]).notNullable();
    t.uuid("merchant_id").references("id").inTable("merchants").notNullable();
    t.uuid("payment_id").references("id").inTable("payments").unique();
    t.bigInteger("amount").notNullable();
    t.jsonb("metadata").nullable();
    t.string("currency").defaultTo("INR").notNullable();
    t.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable("ledger_entries", (t) => {
    t.uuid("id").primary().defaultTo(knex.raw("gen_random_uuid()"));
    t.uuid("transaction_id")
      .references("id")
      .inTable("ledger_transactions")
      .notNullable();
    t.enu("direction", ["debit", "credit"]).notNullable();
    t.bigInteger("amount").notNullable();
    t.uuid("account_id")
      .references("id")
      .inTable("ledger_account")
      .notNullable();
    t.string("currency").defaultTo("INR").notNullable();
    t.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(
    "ALTER TABLE ledger_account ADD CONSTRAINT ledger_account_unique UNIQUE NULLS NOT DISTINCT (owner_id, type);",
  );
  await knex.raw(
    `ALTER TABLE ledger_account ADD CONSTRAINT merchant_account_chk CHECK((type = 'merchant' AND owner_id IS NOT NULL) OR (type <> 'merchant' AND owner_id IS NULL));`,
  );
  await knex.raw(
    `ALTER TABLE ledger_transactions ADD CONSTRAINT ledger_transactions_amount_pos CHECK (amount>0);`,
  );
  await knex.raw(
    `ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_amount_pos CHECK (amount>0);`,
  );
  await knex.raw(
    `CREATE OR REPLACE FUNCTION check_trns_balanced() RETURNS trigger AS $$
    DECLARE diff bigint;
    BEGIN
      SELECT COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount ELSE -amount END),0)
      INTO diff
      FROM ledger_entries WHERE transaction_id=NEW.transaction_id;
    
      IF diff<>0 THEN
       RAISE EXCEPTION 'Transaction % Is unbalanced by %',NEW.transaction_id,diff;
      END IF;
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql;
    `,
  );
  await knex.raw(`
  CREATE OR REPLACE FUNCTION ledger_block_mutation() RETURNS trigger AS $$
  BEGIN
    RAISE EXCEPTION 'ledger is append-only (% on %)', TG_OP, TG_TABLE_NAME;
  END;
  $$ LANGUAGE plpgsql;
`);
  await knex.raw(`CREATE CONSTRAINT TRIGGER trg_trns_balanced
    AFTER INSERT ON ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION check_trns_balanced();`);
  await knex.raw(`
  CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_block_mutation();
`);
  await knex.raw(`
  CREATE TRIGGER ledger_transactions_append_only
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION ledger_block_mutation();
`);
}

export async function down(knex: Knex): Promise<void> {
  // triggers first, then the functions they call
  await knex.raw(`DROP TRIGGER IF EXISTS ledger_transactions_append_only ON ledger_transactions;`);
  await knex.raw(`DROP TRIGGER IF EXISTS ledger_entries_append_only ON ledger_entries;`);
  await knex.raw(`DROP TRIGGER IF EXISTS trg_trns_balanced ON ledger_entries;`);
  await knex.raw(`DROP FUNCTION IF EXISTS ledger_block_mutation();`);
  await knex.raw(`DROP FUNCTION IF EXISTS check_trns_balanced();`);
  // tables in reverse order of creation; constraints go with them
  await knex.schema.dropTable("ledger_entries");
  await knex.schema.dropTable("ledger_transactions");
  await knex.schema.dropTable("ledger_account");
}
