/**
 * Shapes returned by the Rahazone API (server/src/routes). Mirrors client/src/lib/types.ts,
 * limited to what a shareholder can see.
 *
 * For a shareholder the API adds `my_*` fields holding their portion, worked out month by month
 * with the share they held at the time. Admins and accountants get whole-project figures only.
 */
export type Role = 'admin' | 'user' | 'accountant' | 'tenant';

export interface Settings { currency: string; fy_start_month?: string }

export interface User { id: number; name: string; email: string; role: Role; phone?: string | null }

export interface Project {
  id: number; name: string; location?: string | null; description?: string | null; type: string;
  total_investment: number; status: string; created_at: string;
  item_count: number; rented_count: number; income: number; expense: number; net: number;
  /** Sent to admins and accountants only */
  shareholder_count?: number; allocated_percent?: number;
  /** Photograph of the property, if the administrator has added one */
  image_url?: string | null;
  share_percent?: number; invested_amount?: number; my_income?: number; my_expense?: number; my_net?: number;
}

export interface Item {
  id: number; project_id: number; name: string; type: string; floor?: string | null; area_sqft?: number | null;
  expected_rent: number; status: 'vacant' | 'rented' | 'maintenance'; notes?: string | null;
  contract_id?: number | null; tenant_name?: string | null; business_name?: string | null;
  monthly_rent?: number | null; contract_end?: string | null;
}

export interface Contract {
  id: number; item_id: number; tenant_name: string; tenant_phone?: string | null; business_name?: string | null;
  start_date: string; end_date: string; monthly_rent: number; deposit: number; payment_day: number;
  status: 'active' | 'expired' | 'terminated'; notes?: string | null; documents?: Doc[];
}

export interface Doc {
  id: number; project_id: number; title: string; category: string;
  original_name: string; mime_type?: string | null; size?: number | null; created_at: string;
}

export interface Transaction {
  id: number; project_id: number; item_id?: number | null; type: 'income' | 'expense';
  category: string; amount: number; date: string; description?: string | null; item_name?: string | null;
  /** false for security deposits, refunds and transfers: listed but not counted in profit */
  affects_pnl: boolean;
}

/** A profit payment made to a shareholder. */
export interface Distribution {
  id: number; user_id: number; project_id?: number | null; amount: number; date: string;
  mode?: string | null; notes?: string | null; user_name: string; project_name?: string | null;
}

export interface DistributionSummary {
  user_id: number; name: string; earned: number; paid: number; balance: number;
  projects: { project_id: number; share_percent: number; earned: number }[];
}

export interface Feedback {
  id: number; user_id: number; project_id: number; item_id?: number | null; message: string;
  admin_reply?: string | null; replied_at?: string | null; created_at: string;
  user_name: string; project_name: string; item_name?: string | null;
  /** Who wrote it; lets the app tell an administrator's note from anything else */
  user_role?: Role;
}

export interface Monthly {
  month: string; income: number; expense: number; net: number;
  my_income?: number; my_expense?: number; my_net?: number;
}

export interface CategoryRow { type: 'income' | 'expense'; category: string; amount: number; my_amount?: number }

export interface Pnl {
  income: number; expense: number; net: number; deposits_held: number;
  monthly: Monthly[]; byCategory: CategoryRow[];
  share_percent?: number; my_income?: number; my_expense?: number; my_net?: number;
}

export interface Shareholder {
  id: number; user_id: number; share_percent: number; invested_amount: number; name: string;
  /** All-time profit attributed to this shareholder */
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
  /** Already share-weighted for a shareholder */
  monthly: Monthly[]; projects: Project[]; project_count: number; feedback_count: number;
}

// ----- Tenants -----

export interface RentMonth { month: string; due_date: string; amount: number; paid: number; status: 'paid' | 'part' | 'due' | 'upcoming' }

export interface RentDue {
  /** Above zero: rent owed today. Below zero: paid ahead. */
  balance: number;
  opening_due: number; charged: number; paid: number;
  overdue_since: string | null;
  next_due: { date: string; amount: number } | null;
  /** Newest first: the next due date, then the months behind it */
  months: RentMonth[];
}

/** Money received for a tenancy, as the office recorded it. */
export interface Receipt { id: number; category: string; amount: number; date: string; description?: string | null; affects_pnl: boolean }

export interface Tenancy {
  id: number; status: 'active' | 'expired' | 'terminated'; tenant_name: string; business_name?: string | null;
  start_date: string; end_date: string; monthly_rent: number; deposit: number; payment_day: number;
  /** `image_url` is the unit's own photograph, if the office has added one */
  unit: { id: number; name: string; type: string; floor?: string | null; area_sqft?: number | null; image_url?: string | null };
  project: { id: number; name: string; location?: string | null; image_url?: string | null };
  due: RentDue; payments: Receipt[]; documents: Doc[];
}

/** A tenancy as its owners see it: with how to reach the tenant. */
export interface TenancyView extends Tenancy {
  tenant_phone?: string | null; tenant_email?: string | null;
  /** False until the office gives the tenant a login: before that, what is owed is not worked out */
  rent_tracked: boolean;
}

export interface TenantHome { tenancies: Tenancy[]; pay_enabled: boolean }
