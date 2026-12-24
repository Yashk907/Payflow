import type { Knex } from "knex";


export async function up(knex: Knex): Promise<void> {
    await knex("ledger_account").insert([
        {owner_id : null,type : "gateway_holding"},
        {owner_id : null,type : "platform_fees"},
    ]);
    await knex.raw(`INSERT INTO ledger_account (owner_id,type) SELECT id,'merchant' FROM merchants ON CONFLICT (owner_id,type) DO NOTHING` );
}


export async function down(knex: Knex): Promise<void> {
    await knex("ledger_account")
    .whereNull("owner_id")
    .whereIn("type",["gateway_holding","platform_fees"])
    .del();
}

