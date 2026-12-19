export type ledgerAccountType = "gateway_holding" | "platform_fees" | "merchant";
export type LedgerAccountRow = {
  id: string;
  owner_id: string | null;
  type: ledgerAccountType;
  currency: string;
  created_at: Date;
};