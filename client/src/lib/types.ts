/** admin: everything. accountant: all projects, bookkeeping and the accounts module. user: a shareholder. */
export type Role = 'admin' | 'user' | 'accountant' | 'tenant';

export interface Settings {
  currency: string;
  /** Picture at the top of the phone app's sign-in screen, if one has been added */
  cover_url?: string | null;
}

export interface User { id: number; name: string; email: string; role: Role; phone?: string | null; created_at?: string; project_count?: number }

export interface Project {
  id: number; name: string; location?: string | null; description?: string | null; type: string;
  total_investment: number; status: string; created_at: string;
  item_count: number; rented_count: number; income: number; expense: number; net: number;
  /** Sent to admins and accountants only: shareholders are told nothing about other holders */
  shareholder_count?: number; allocated_percent?: number;
  /** Photograph of the property, if one has been added */
  image_url?: string | null;
  share_percent?: number; invested_amount?: number; my_net?: number;
}

export interface Item {
  id: number; project_id: number; name: string; type: string; floor?: string | null; area_sqft?: number | null;
  expected_rent: number; status: 'vacant' | 'rented' | 'maintenance'; notes?: string | null; created_at: string;
  /** Photograph of the unit, if one has been added */
  image_url?: string | null;
  contract_id?: number | null; tenant_name?: string | null; business_name?: string | null; monthly_rent?: number | null; contract_end?: string | null;
}

export interface Contract {
  id: number; item_id: number; tenant_name: string; tenant_phone?: string | null; tenant_email?: string | null;
  tenant_id_number?: string | null; tenant_address?: string | null; business_name?: string | null;
  start_date: string; end_date: string; monthly_rent: number; deposit: number; payment_day: number;
  status: 'active' | 'expired' | 'terminated'; notes?: string | null; created_at: string;
  documents?: Doc[]; item_name?: string; project_id?: number; project_name?: string;
  /** App login attached to this tenancy (admins only), and where its rent dues start */
  tenant_user_id?: number | null; tenant_login?: string | null; dues_from?: string | null; opening_due?: number;
}

export interface Doc {
  id: number; project_id: number; item_id?: number | null; contract_id?: number | null; title: string; category: string;
  file_name: string; original_name: string; mime_type?: string; size?: number; created_at: string;
}

export interface Transaction {
  id: number; project_id: number; item_id?: number | null; contract_id?: number | null; type: 'income' | 'expense';
  category: string; amount: number; date: string; description?: string | null; item_name?: string | null;
  /** false for security deposits, refunds and transfers: shown in the ledger but excluded from profit */
  affects_pnl: boolean;
  /** Cash or bank account the money went into or came out of; null when not recorded */
  account_id?: number | null; account_name?: string | null;
}

/** A profit payment made to a shareholder. */
export interface Distribution {
  id: number; user_id: number; project_id?: number | null; amount: number; date: string; mode?: string | null; notes?: string | null;
  created_at: string; user_name: string; project_name?: string | null;
  account_id?: number | null; account_name?: string | null;
}

export interface DistributionSummary {
  user_id: number; name: string; earned: number; paid: number; balance: number;
  projects: { project_id: number; share_percent: number; earned: number }[];
}

export interface Feedback {
  id: number; user_id: number; project_id: number; item_id?: number | null; message: string;
  admin_reply?: string | null; replied_at?: string | null; created_at: string;
  user_name: string; project_name: string; item_name?: string | null;
}

export interface Monthly { month: string; income: number; expense: number; net: number; my_income?: number; my_expense?: number; my_net?: number }

export interface Pnl {
  income: number; expense: number; net: number; deposits_held: number; monthly: Monthly[];
  byCategory: { type: 'income' | 'expense'; category: string; amount: number; my_amount?: number }[];
  share_percent?: number; my_income?: number; my_expense?: number; my_net?: number;
}

export interface Shareholder {
  id: number; user_id: number; share_percent: number; invested_amount: number; name: string; email?: string;
  /** All-time profit attributed to this shareholder, using the share held in each month */
  earned: number;
}

export interface ShareHistory { id: number; user_id: number; name: string; share_percent: number; effective_from: string }

export interface ProjectDetail extends Project {
  items: Item[]; shareholders: Shareholder[]; documents: Doc[]; pnl: Pnl; share_history: ShareHistory[];
}

export interface ItemDetail extends Item {
  project: { id: number; name: string; location?: string | null };
  contracts: Contract[]; documents: Doc[]; transactions: Transaction[];
  income: number; expense: number; net: number; deposits_held: number;
}

export interface Portfolio {
  totals: { income: number; expense: number; net: number; items: number; rented: number; invested: number };
  monthly: Monthly[]; projects: Project[]; project_count: number; feedback_count: number;
  expiring_contracts: { id: number; tenant_name: string; end_date: string; item_name: string; project_name: string; project_id: number; item_id: number }[];
}

// ----- Accounts module -----

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export type VoucherType = 'journal' | 'receipt' | 'payment' | 'contra' | 'opening';

export interface AccountGroup { type: AccountType; key: string; label: string }

export interface Account {
  id: number; code: string | null; name: string; type: AccountType; subtype: string; system_key: string | null;
  description: string | null; is_active: boolean;
  /** Debit-positive. Income and expense accounts show the financial year to date. */
  balance: number;
}

export interface MoneyAccount { id: number; code: string | null; name: string; system_key: string | null }

export interface AccountsMeta {
  groups: AccountGroup[]; voucher_types: VoucherType[];
  settings: { fy_start_month: number; books_locked_until: string };
  projects: { id: number; name: string }[];
  first_date: string | null; last_date: string | null; today: string;
}

export interface AccountsOverview {
  as_at: string; fy_start: string; assets: number; liabilities: number; equity: number; difference: number;
  income: number; expense: number; profit: number; cash_bank: number;
  money: (MoneyAccount & { balance: number })[];
  unallocated: number; unallocated_id: number; suspense: number; suspense_id: number; deposits: number; deposits_id: number;
  journal_count: number; account_count: number; locked_until: string; tagged_cash: number; tagged_bank: number;
}

export interface TrialBalanceRow {
  id: number; code: string | null; name: string; type: AccountType; subtype: string;
  /** Debit-positive */
  opening: number; debit: number; credit: number; closing: number;
}
export interface TrialBalance {
  from: string; to: string; rows: TrialBalanceRow[]; difference: number;
  totals: { opening_debit: number; opening_credit: number; debit: number; credit: number; closing_debit: number; closing_credit: number };
}

export interface StatementAccount {
  id: number | null; code: string | null; name: string; amount: number; prev: number;
  from?: string; to?: string; prev_from?: string; prev_to?: string;
}
export interface StatementGroup { key: string; label: string; accounts: StatementAccount[]; total: number; prev_total: number }
export interface StatementSection { groups: StatementGroup[]; total: number; prev_total: number }

export interface BalanceSheet {
  as_at: string; compare_at: string; fy_start: string;
  assets: StatementSection; liabilities: StatementSection; equity: StatementSection;
  total_equity_liabilities: number; prev_total_equity_liabilities: number; difference: number;
}

export interface ProfitLoss {
  from: string; to: string; prev_from: string | null; prev_to: string | null;
  income: StatementSection; expense: StatementSection; net: number; prev_net: number;
}

/** Where a posting came from: T = project transaction, D = profit payment, J = journal voucher */
export type LedgerSource = 'T' | 'D' | 'J';

export interface LedgerLine {
  src: LedgerSource; src_id: number; date: string; vtype: string; vno: string; reference: string | null;
  project_id: number | null; project_name: string | null; narration: string | null;
  contra_id: number | null; contra: string | null; debit: number; credit: number; balance: number;
}
export interface Ledger {
  account: Pick<Account, 'id' | 'code' | 'name' | 'type' | 'subtype' | 'system_key'>;
  from: string | null; to: string | null; opening: number; includes_prior_profit: boolean;
  lines: LedgerLine[]; debit: number; credit: number; closing: number;
}

export interface DayBookVoucher {
  src: LedgerSource; src_id: number; date: string; vtype: string; vno: string; reference: string | null; narration: string | null;
  project_id: number | null; project_name: string | null; amount: number;
  lines: { account_id: number; account: string; code: string | null; project_name: string | null; narration: string | null; debit: number; credit: number }[];
}
export interface DayBook { from: string | null; to: string | null; vouchers: DayBookVoucher[]; total: number }

export interface JournalLine {
  id?: number; account_id: number; account_name?: string; account_code?: string | null;
  project_id: number | null; project_name?: string | null; debit: number; credit: number; description: string | null;
}
export interface Journal {
  id: number; voucher_type: VoucherType; entry_no: string; date: string; reference: string | null; narration: string | null;
  created_at: string; updated_at: string | null; created_by_name: string | null; lines: JournalLine[]; amount: number;
}
