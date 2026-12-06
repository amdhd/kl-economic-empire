import type { DealsState } from './deals';
// Core game-state contract. Everything here is plain JSON-serialisable data.
// Monetary *ledger balances* are integer minor units (sen / US cents) held in JS numbers
// (safe up to ±9e15 minor units = RM 90 trillion); macro *flows* are MYR floats.

export type Currency = 'MYR' | 'USD';
export type Exchange = 'MY' | 'US';
export type GameSpeed = 1 | 2 | 3 | 5;
export type TickerId = `${Exchange}:${string}`;

export type SectorId = 'fin' | 'prop' | 'util' | 'tech' | 'cons' | 'health' | 'ind';
export type GlobalDriver = 'semis' | 'software' | 'ads' | 'consumer' | 'energy' | 'finance' | 'health' | 'industrial' | 'auto';

export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
}

// ---------------------------------------------------------------- clock / scheduler
export interface ClockState {
  /** Epoch hours (UTC hours since 1970) of the last fully processed hour boundary. */
  hour: number;
  /** Game milliseconds accumulated inside the current hour, [0, 3_600_000). Visual only. */
  subHourMs: number;
  speed: GameSpeed;
  paused: boolean;
  startHour: number;
  endHour: number;
}

export interface SchedulerState {
  /** KL day number (days since 1970 in KL time) of the last processed daily boundary. */
  lastDay: number;
  /** Year*12+month0 of the last closed month. */
  lastMonthKey: number;
  lastWeekDay: number;
  campaignEnded: boolean;
  ticks: number;
  mtdGdpNominal: number;
  mtdGdpReal: number;
  mtdDays: number;
  startNav: number;
}

// ---------------------------------------------------------------- companies & market
export interface CompanySeed {
  id: TickerId;
  code: string; // exchange code / ticker
  displayName: string;
  legalName: string;
  exchange: Exchange;
  sector: SectorId; // KL sector used for KL/Malaysia exposure
  driver: GlobalDriver; // global demand driver
  industry: string;
  exposure: { kl: number; my: number; global: number };
  /** Fictional annual revenue at start, major units of listing currency. */
  revenue: number;
  ebitdaMargin: number;
  laborShare: number; // of operating costs
  energyShare: number; // of operating costs
  depreciationPct: number; // of revenue
  debt: number; // major units
  cash: number;
  shares: number;
  basePE: number;
  payout: number;
  vol: number; // annualised idiosyncratic volatility
  rateSensitivity: number; // valuation duration multiplier
  /** Share of operating costs priced off world commodity indices (model 2; ASSUMPTION). */
  commodityCost?: Partial<Record<CommodityId, number>>;
  /** Share of revenue priced off a world commodity index (model 2; ASSUMPTION). */
  commodityRevenue?: Partial<Record<CommodityId, number>>;
  /** Revenue lift per RM40bn of AI data-centre and semiconductor FDI building or operating (D-121; ASSUMPTION). */
  fdiBeta?: number;
  geo?: GeoPoint;
}

export interface GeoPoint {
  lng: number;
  lat: number;
  label: string;
  locationType: 'hq' | 'office' | 'branch' | 'asset';
  verificationSource: string;
}

export interface MonthlyFinancials {
  monthKey: number;
  revenue: number;
  ebitda: number;
  ebit: number;
  interest: number;
  pbt: number;
  taxKL: number;
  taxOther: number;
  netIncome: number;
  dividends: number;
}

export interface CompanyState {
  id: TickerId;
  // accrual for the current (open) month
  mtd: { revenue: number; laborCost: number; energyCost: number; otherCost: number; depreciation: number; interest: number };
  /** Last 12 closed months, oldest first. */
  history: MonthlyFinancials[];
  cash: number;
  debt: number;
  retained: number;
  shares: number;
  revenueShock: number; // multiplicative, event-driven, decays to 1
  sentiment: number; // log-premium on valuation, event-driven, decays to 0
  lastDps: number;
}

export interface Bar {
  t: number; // KL day number (daily) or epoch hour (hourly)
  o: number;
  h: number;
  l: number;
  c: number;
  v: number; // traded value, major units
}

export interface QuoteState {
  price: number;
  prevClose: number;
  open: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;
  /** SWF traded value in this session (major units): impact and liquidity limits are cumulative. */
  fundDayValue: number;
  fundamental: number;
  daily: Bar[]; // bounded
  hourly: Bar[]; // bounded
}

export interface IndexState {
  value: number;
  prevClose: number;
  divisor: number;
  daily: { t: number; v: number }[];
}

export interface MarketState {
  quotes: Record<TickerId, QuoteState>;
  indices: { MY: IndexState; US: IndexState };
  sessionOpen: { MY: boolean; US: boolean };
  /** Local date key (YYYYMMDD) of the current/last session and of the last finalised daily bar. */
  sessionDay: { MY: number; US: number };
  closedDay: { MY: number; US: number };
  sectorShock: Record<string, number>;
}

// ---------------------------------------------------------------- fund
export interface Position {
  units: number;
  /** Total cost in listing-currency minor units, incl. fees. */
  costMinor: number;
  /** Total cost converted at trade-date FX, MYR sen. */
  costMYR: number;
  realizedMinor: number;
  dividendsMinor: number;
}

export type OrderStatus = 'queued' | 'filled' | 'rejected' | 'cancelled' | 'expired';
export interface Order {
  id: number;
  ticker: TickerId;
  side: 'buy' | 'sell';
  units: number;
  status: OrderStatus;
  createdMin: number;
  expiresMin: number;
  filledMin?: number;
  fillPrice?: number;
  feesMinor?: number;
  reason?: string;
}

export type FundTxType = 'private' | 'buy' | 'sell' | 'dividend' | 'fx' | 'injection' | 'withdrawal' | 'fee';
export interface FundTx {
  id: number;
  atMin: number;
  type: FundTxType;
  ticker?: TickerId;
  units?: number;
  price?: number;
  currency: Currency;
  amountMinor: number; // signed cash effect in `currency`
  note: string;
  fx?: number;
  counterCurrency?: Currency;
  counterAmountMinor?: number;
  realizedMinor?: number;
  realizedMYR?: number;
}

export interface FundState {
  myrCash: number; // sen
  usdCash: number; // cents
  positions: Partial<Record<TickerId, Position>>;
  orders: Order[];
  tx: FundTx[];
  nextId: number;
  dividendTransferPct: number; // share of dividends sent to treasury monthly
  pendingDividendTransfer: number; // sen accrued for transfer at month end
  totalInjectedMYR: number;
  totalWithdrawnMYR: number;
  realized: Record<Currency, number>; // cumulative minor units, survives liquidation
  realizedMYR: number; // sen at sale-date FX less acquisition basis
  dividends: Record<Currency, number>; // cumulative net minor units
  feesPaidMYR: number;
  navHistory: { t: number; nav: number }[]; // KL day, sen
}

// ---------------------------------------------------------------- government
export interface TaxPolicy {
  corporate: number; // on taxable profits within the campaign jurisdiction
  property: number; // commercial assessment on rental value
  consumption: number; // levy on consumer & visitor spending
  household: number; // flat income surcharge (legacy campaigns; 0 and hidden when the income tax is active)
  incomeTax: number; // progressive income-tax schedule as a multiple of statutory band rates (1 = statutory)
}

export type BudgetCategory = 'health' | 'services' | 'safety' | 'development' | 'admin' | 'transfers';
export type BudgetPolicy = Record<BudgetCategory, number>; // MYR per month

export interface BorrowingPolicy {
  cashBufferMonths: number;
  maxDebtToGdp: number;
}

export interface Policies {
  tax: TaxPolicy;
  budget: BudgetPolicy;
  borrowing: BorrowingPolicy;
}

export interface PendingPolicy {
  id: number;
  createdMin: number;
  effectiveMin: number;
  kind: 'tax' | 'budget' | 'borrowing' | 'trade' | 'commodity' | 'development' | 'partner';
  patch: Partial<TaxPolicy> | Partial<BudgetPolicy> | Partial<BorrowingPolicy> | Partial<TradePolicy> | Partial<CommodityPolicy> | { annual: number } | { partner: PartnerId; tariff: number };
  label: string;
}

export type ProjectKind = 'transport' | 'connectivity' | 'housing' | 'resilience' | 'health' | 'zone' | 'port' | 'industrial' | 'energy';
export interface ProjectState {
  concessionDealId?: number;
  id: number;
  templateId: string;
  name: string;
  kind: ProjectKind;
  cost: number; // MYR
  spent: number; // MYR, nominal (includes cost escalation)
  work: number; // MYR at base construction prices; complete when work >= cost
  startDay: number;
  durationDays: number;
  status: 'building' | 'complete' | 'cancelled';
  completedDay?: number;
}

export type LedgerKind =
  | 'tax_corporate'
  | 'tax_property'
  | 'tax_consumption'
  | 'tax_household'
  | 'federal_grant'
  | 'opex'
  | 'capex'
  | 'interest'
  | 'borrowing'
  | 'principal'
  | 'swf_contribution'
  | 'swf_transfer_in'
  | 'emergency';

export interface GovMonthFlows {
  dealEscrowOut: number;
  dealEscrowIn: number;
  taxCorporate: number;
  taxProperty: number;
  taxConsumption: number;
  taxHousehold: number;
  federalGrant: number;
  importTariff: number;
  exportSupport: number;
  soeDividend: number; // PETRONAS and Khazanah dividends to the treasury
  petroleumTax: number; // petroleum income tax on upstream profit
  commodityDuty: number; // palm export duty and steel safeguard duty
  subsidy: number; // fuel price ceiling and wheat subsidies
  opex: number;
  capex: number;
  interest: number;
  borrowing: number;
  principal: number;
  swfContribution: number;
  swfTransferIn: number;
  emergency: number;
  taxIncome: number; // progressive personal income tax (schema 11)
  nonTaxRevenue: number; // licences, fees, fines, rentals and similar non-tax receipts (schema 11)
  policyLevy: number; // carbon tax and foreign-worker levy (schema 9)
  policyGrant: number; // FDI co-investment grants, AI, reskilling and green programmes (schema 9)
}

export type RatingOutlook = 'positive' | 'stable' | 'negative';
export interface RatingFactor { id: string; label: string; value: string; notches: number; note: string }
export interface RatingPillar { id: 'structural' | 'macro' | 'public' | 'external'; label: string; notches: number; factors: RatingFactor[] }
/** Scorecard output: implied rating in notches (continuous) and the pillars that built it. */
export interface RatingCard { implied: number; pillars: RatingPillar[] }

/** Financial-regulation state (D-152): AML/FATF standing, the deposit-insurance fund and bank-stress history. */
export interface RegulationState {
  /** AML/CFT effectiveness, 0–100; moves slowly toward the level the player's spending and act support. */
  amlIndex: number;
  greyListed: boolean;
  /** Month key of the last annual mutual evaluation (-1 before the first close). */
  lastReviewMonth: number;
  /** Deposit-insurance fund, MYR, built from bank premiums and drawn on in a bank failure. */
  depositFund: number;
  /** Cumulative bank recapitalisation paid by the treasury, and the amount absorbed by bail-in, MYR. */
  bailouts: number;
  bailIns: number;
  /** Bank stress at the last close, 0 (calm) to 1 (severe). */
  stress: number;
}

export interface GovernmentState {
  ledger: { kind: keyof GovMonthFlows; amountMinor: number; balanceMinor: number }[];
  treasury: number; // sen
  debt: number; // sen
  avgDebtRate: number;
  accruedInterest: number; // MYR
  unpaidObligations: number; // MYR
  daysInArrears: number;
  policies: Policies;
  pending: PendingPolicy[];
  projects: ProjectState[];
  nextId: number;
  /** Month-to-date flows, MYR. Reset at month close. */
  mtd: GovMonthFlows;
  /** Corporate tax accrued but not yet collected (collected at month close). */
  accruedCorporateTax: number;
  publicAssets: number; // MYR, depreciated capitalised projects
  bondYield: number;
  /** Assigned long-term rating as a notch on the 21-step scale (0 = D … 20 = AAA, 13 = BBB+); see `engine/rating.ts` (D-150). */
  creditRating: number;
  /** Rating outlook and the scorecard behind it (D-150); absent in older saves until the next month close. */
  ratingOutlook?: RatingOutlook;
  ratingCard?: RatingCard;
  /** Month key of the last rating action, and the log of actions (newest last, capped). */
  ratingActionMonth?: number;
  ratingHistory?: { monthKey: number; from: number; to: number; outlook: RatingOutlook }[];
  marketAccess: boolean;
  serviceQuality: number; // 0..1
  insolvent: boolean;
  /** Consecutive month closes an insolvent government ended with no arrears (D-136); absent in older saves = 0. */
  solventMonths?: number;
  /** Cumulative effects of completed projects. */
  resilience: number;
  tourismBoost: number;
  housingFactor: number;
  serviceBoost: number;
  mtdArrearsDays: number;
  /** Development-programme capex paid this month (MYR), so reports can split capex from projects and infrastructure. */
  mtdDevelopmentPaid?: number;
  pendingEmergency: number; // MYR of event damage to be paid as emergency outlays
}

// ---------------------------------------------------------------- economy
export interface SectorState {
  id: SectorId;
  capacity: number; // real gross output capacity, MYR/day at base prices
  output: number; // real gross output, MYR/day (last day)
  price: number; // index, 1 = base
  employment: number;
  productivity: number; // multiplier, 1 = base
  capital: number; // MYR nominal
  pipeline: number[]; // capacity additions maturing over coming months (real MYR/day)
  investmentMonthly: number; // MYR, current monthly plan
  infraBoost: number; // cumulative productivity uplift from completed public projects
  retained: number; // MYR, last month's retained after-tax profit (internal funds)
  avgUtil: number; // smoothed utilisation
  mtd: { output: number; nominalOutput: number; va: number; realVa: number; wages: number; profit: number; taxableProfit: number; demand: number };
  utilization: number;
  demandCapped: number; // demand servable by capital capacity, real MYR/day
  lastMonthProfit: number;
}

export interface HouseholdState {
  population: number;
  laborForce: number;
  employed: number;
  wageIndex: number;
  savings: number; // MYR
  loans: number; // MYR (mirror of bank household loans)
  mpc: number;
  permanentIncome: number; // smoothed daily disposable income, MYR
  confidence: number; // 0..1
  expectedInflation: number;
  rentIndex: number;
  lastMonthDisposable: number;
  lastMonthReal: number;
  otherIncomeMonthly: number; // distributed profits/rents, MYR per month
  newCreditMonthly: number; // household credit granted for the current month, MYR
  /** Smoothed listed-equity price index relative to campaign start (1 = opening), for the wealth effect. */
  equityIndex: number;
  mtd: { wages: number; transfers: number; other: number; tax: number; debtService: number; disposable: number; consumption: number; rent: number };
}

export interface BankState {
  reserves: number;
  loansH: number;
  loansF: number;
  deposits: number;
  capital: number;
  lendingRate: number;
  depositRate: number;
  nplRate: number; // monthly default rate
  willingness: number; // 0..1
  mtdNewLoans: number;
  mtdInterestH: number;
  mtdAmortH: number;
  firmCreditRatio: number; // share of firm credit demand met last month
  mtdDefaults: number;
  lastProfit: number;
}

export interface ExternalState {
  myDemand: number; // rest-of-Malaysia demand index (1 = base level)
  globalDemand: number;
  usDemand: number;
  techCycle: number;
  oil: number; // index, 1 = US$75/bbl
  tourism: number;
  opr: number;
  fedRate: number;
  mgs10: number;
  ust10: number;
  myrPerUsd: number;
  riskAppetite: number; // 0..1
  myInflation: number;
  usPrice: number; // US price level index
  drivers: Record<GlobalDriver, number>;
  /** Hidden mean-reverting cycle states (log deviations) behind the observable indices. */
  cycles: Record<string, number>;
  daysElapsed: number;
}

export interface ActiveEvent {
  id: number;
  templateId: string;
  title: string;
  startDay: number;
  endDay: number;
  ticker?: TickerId;
  magnitude: number;
}

export interface NewsItem {
  id: number;
  atMin: number;
  kind: 'event' | 'policy' | 'market' | 'report' | 'fund' | 'system';
  tone: 'good' | 'bad' | 'neutral';
  title: string;
  body?: string;
  /** Reactive news (D-146): the fictional public figure quoted, if any. */
  voice?: VoiceId;
}

/** Fictional public figures who react to policy and conditions (D-146). */
export type VoiceId = 'union' | 'opposition' | 'business' | 'developers' | 'economist' | 'consumers' | 'investors';
/** Population groups polled each month (D-146). Display only: approval still comes from the satisfaction formula. */
export type PollGroup = 'b40' | 'm40' | 't20' | 'business' | 'investors';

/** What the reaction engine compares against, taken each Monday (D-146). */
export interface ReactionSnapshot {
  day: number;
  tax: TaxPolicy;
  /** Announced lever settings (`leverTarget`), so a decision is reacted to when it is made. */
  levers: Partial<Record<LeverId, number>>;
  budgetTotal: number;
  opr: number;
  fx: number;
  inflation: number;
  unemployment: number;
  approval: number;
  housing: number;
  indexMY: number;
  creditRating: number;
  congested: string[];
}

export interface VoiceQuote { day: number; voice: VoiceId; topic: string; stance: 'for' | 'against' | 'warn'; text: string }

export interface ReactionsState {
  /** Opening snapshot: the polls measure policy against it. */
  opening: ReactionSnapshot;
  last: ReactionSnapshot;
  /** Topic → first KL day it may be reported again. */
  cooldown: Record<string, number>;
  /** Weekly house-price index, last 13 Mondays, for the three-month change. */
  housingWeeks: number[];
  quotes: VoiceQuote[];
  /** Month-end polls, newest last (bounded). */
  polls: { monthKey: number; values: Record<PollGroup, number> }[];
}

export interface Indicators {
  nominalGdpAnnual: number; // last closed month × 12
  realGdpAnnual: number;
  realGrowthYoY: number;
  cpi: number;
  inflationYoY: number;
  inflationMoM: number;
  unemployment: number;
  approval: number; // 0..100
  satisfaction: { employment: number; income: number; affordability: number; services: number; trust: number; stability: number };
  debtToGdp: number;
  deficitToGdp: number;
  publicNetWorth: number; // MYR
  gini: number;
  score: ScoreBreakdown;
}

export interface ScoreBreakdown {
  growth: number;
  wealth: number;
  satisfaction: number;
  stability: number;
  /** Model 3 (D-059): US$ GDP, exports and ringgit against the ten largest economies. */
  standing?: number;
  total: number;
  caps: string[];
}

export interface MonthlyReport {
  monthKey: number;
  label: string;
  nominalGdp: number;
  realGdp: number;
  gdpBySector: Record<SectorId, number>;
  /** Oil & gas and palm oil value added outside the seven sectors (model 2). */
  resourceGdp?: number;
  cpi: number;
  /** CPI excluding administered pump prices (model 2). */
  coreCpi?: number;
  inflationYoY: number;
  unemployment: number;
  employment: number;
  wageIndex: number;
  realDisposablePerCapita: number;
  gov: GovMonthFlows;
  /** Part of `gov.capex` that was the federal development programme; the rest is projects and infrastructure builds. */
  developmentPaid?: number;
  treasury: number; // MYR
  debt: number; // MYR
  bondYield: number;
  fundNav: number; // MYR
  fundNetFlows: number; // cumulative treasury→fund injections minus withdrawals, MYR
  fundReturnMoM: number; // excludes transfers
  approval: number;
  /** House price index at this month's close (D-118); absent in reports made before it. */
  housingIndex?: number;
  investment: number;
  newLoans: number;
  npl: number;
  myrPerUsd: number;
  indexMY: number;
  indexUS: number;
  events: string[];
  policies: string[];
  notes: string[];
  reconciliation?: { openingTreasuryMinor: number; closingTreasuryMinor: number; netCashMinor: number; cashResidualMinor: number; openingDebtMinor: number; closingDebtMinor: number; debtResidualMinor: number };
  score: ScoreBreakdown;
}

export interface DailyPoint {
  t: number; // KL day
  treasury: number; // MYR
  nav: number; // MYR
  debt: number;
  cpi: number;
  unemployment: number;
  approval: number;
  fx: number;
  gdpRunRate: number; // annualised nominal GDP from today's VA
}

export interface PlayerAction {
  atMin: number;
  type: string;
  payload: unknown;
}

export interface GameState {
  deals: DealsState;
  controls: {
    lastTaxReliefMYR: number;
    incentives: { sector: SectorId; cut: number; startMin: number; endMin: number }[];
    /** `everyMonths` (schema 8) is the step interval: 12 = annual player plans (default), 1 = the monthly-indexed opening path. */
    plans: { category: BudgetCategory; monthly: number; growth: number; remaining: number; nextMonth: number; everyMonths?: 1 | 12 }[];
    outcomes: { health: number; services: number; safety: number };
    debt: { newTermMonths: number; averageMonths: number; refinance: number };
    fxBand: { enabled: boolean; lower: number; upper: number; dailyUSD: number; reserveFloorUSD: number; status: string };
  };
  schemaVersion: number;
  campaignId: string;
  seed: number;
  scenario: ScenarioId;
  clock: ClockState;
  scheduler: SchedulerState;
  rng: RngState;
  companies: Record<TickerId, CompanyState>;
  market: MarketState;
  fund: FundState;
  government: GovernmentState;
  sectors: Record<SectorId, SectorState>;
  households: HouseholdState;
  bank: BankState;
  external: ExternalState;
  trade: TradeState;
  centralBank: CentralBankState;
  world: WorldState;
  soe: SoeState;
  fiscal: FiscalState;
  /** Schema 9 (model 3): toggle-and-slider policy levers, AI adoption and their phase cycles (D-059). */
  policy: PolicyState;
  /** Financial regulation (D-152); absent only before the schema-24 migration. */
  regulation: RegulationState;
  /** Schema 9 (model 3): foreign direct investment pledges, pipeline and metrics (D-059). */
  fdi: FdiState;
  /** Schema 14 (D-079): campaign length and the opt-in Boom sandbox. */
  mode: { boom: boolean; months: import('../data/boom').CampaignMonths };
  /** Schema 13 (model 3): trade-ministry ledger at official 2025 levels, promotion programmes and product deals (D-077). */
  tradeBook: TradeBookState;
  /** Boom-mode infrastructure limits (D-084). Absent in realistic campaigns and in saves made before it. */
  infra?: InfraState;
  /** House price index readout (D-118). */
  housing: HousingState;
  /** Reactive news, public figures and group polls (D-146). Display only; no economic effect. */
  reactions: ReactionsState;
  events: { active: ActiveEvent[]; nextId: number; log: ActiveEvent[] };
  indicators: Indicators;
  baseline: BaselineSnapshot;
  news: NewsItem[];
  nextNewsId: number;
  daily: DailyPoint[];
  reports: MonthlyReport[];
  actions: PlayerAction[];
  /** Policy history for reports (bounded). */
  policyLog: { atMin: number; effectiveMin: number; label: string }[];
  /** Trust shocks from recent policy changes; decays monthly. */
  policyChurn: number;
}

export type TradeDealStatus = 'draft' | 'talks' | 'inForce' | 'collapsed' | 'withdrawn';
/** A product chapter negotiated with one partner: we ask for access for `product` at depth `ask`; they ask us to open
 * `concession` at depth `give`. */
export interface TradeDeal {
  id: number;
  partner: PartnerId;
  product: import('../data/trade').ExportProductId;
  ask: 1 | 2;
  concession: import('../data/trade').ConcessionId;
  give: 0 | 1 | 2;
  /** The concession and depth the partner currently demands; signing needs our offer to meet it. */
  wanted: { concession: import('../data/trade').ConcessionId; give: 1 | 2 };
  status: TradeDealStatus;
  rounds: number;
  createdDay: number;
  concludeDay: number | null;
  startDay: number | null;
  note: string;
}
type ByProduct = Record<import('../data/trade').ExportProductId, number>;
type ByImport = Record<import('../data/trade').ImportCategoryId, number>;
export interface TradeMonth { monthKey: number; days: number; exports: ByProduct; imports: ByImport; partners: Record<PartnerId, number>; promotion: number; policyExports: number }
export interface TradeBookState {
  enabled: boolean;
  /** Opening nominal GDP ÷ 2025 nominal GDP: carries 2025 official levels to the campaign opening. */
  scale: number;
  /** Driver levels when the ledger opened; the economy-side bases are captured on the first settled day. */
  base: { drivers: Record<import('../data/trade').TradeDriver, number>; prices: Record<SectorId, number>; fx: number; fxUs: number; access: Record<PartnerId, number>;
    inputImports: number; consumerImports: number; investment: number; gdp: number; captured: boolean };
  programmes: Record<import('../data/trade').ProgrammeId, { budget: number; boost: number; next: { budget: number; fromDay: number } | null }>;
  deals: TradeDeal[];
  nextDealId: number;
  /** Extra real export demand won by policy, per core sector and day (computed on the previous settlement). */
  policyReal: Record<SectorId, number>;
  /** Share of each sector's home demand lost to imports opened by concessions in force. */
  displacement: Record<SectorId, number>;
  /** The last settled day, MYR. */
  day: { exports: ByProduct; imports: ByImport; partners: Record<PartnerId, number>; promotion: number; policyExports: number; importedContent: number };
  mtd: TradeMonth;
  history: TradeMonth[];
}

export interface TradePolicy { tariff: number; exportBudgetMonthly: number }
export interface TradeState {
  trackingStartDay: number;
  policy: TradePolicy;
  readiness: number;
  mtdExports: number;
  mtdImports: number;
  history: { monthKey: number; exports: number; imports: number; tariff: number; support: number }[];
}
export interface CentralBankState {
  usdReserves: number; // US cents; usable FX component only, excludes gold/SDRs/IMF
  myrCash: number; // sen; segregated, cannot be transferred to treasury or SWF
  openingEquityMYR: number;
  pressure: number; // log FX effect, decays daily
  dailyUsdUsed: number;
  lastInterventionDay: number;
  tx: { atMin: number; side: 'buyUSD' | 'sellUSD'; usdMinor: number; myrMinor: number; rate: number }[];
  /** Monetary policy (D-075). 'auto' follows the fictional BNM rule; 'manual' steers the OPR towards `targetOpr`. */
  mode: 'auto' | 'manual';
  targetOpr: number;
  srr: number; // statutory reserve requirement, share of deposits
  qeHoldings: number; // MYR of government bonds held by BNM
  bills: number; // sen of BNM sterilisation bills held by banks (a central-bank liability)
  credibility: number; // 0..100; falls when manual policy strays far from the rule
  remitShare: number; // share of monthly reserve income paid to the treasury
  lastIncome: number; // sen, net reserve income of the last closed month
  mpc: { day: number; from: number; to: number; rule: number }[];
  /** Reserve-accumulation programme and gold holdings (D-132). Gold is outside `usdReserves`. */
  goldTonnes: number;
  goldCostUsd: number; // US cents paid for the gold (the wealth score values it at cost)
  moneyCreated: number; // sen of base money BNM created to buy reserves and has not mopped up (a BNM liability)
  reserveLiquidity: number; // MYR of recently created money, fades 15% a month; lifts inflation and weakens the ringgit
  reserveProgramme: {
    monthlyUsd: number; targetUsd: number; goldShare: number; sterilise: number;
    lastBoughtUsd: number; lastGoldUsd: number; lastBills: number; lastCreated: number; totalBoughtUsd: number; // US cents / sen of the last close, and since the start
  };
}
/** A capacity order in progress (Boom-mode infrastructure, D-084). */
export interface InfraBuild { id: number; network: import('../data/infrastructure').NetworkId; steps: number; cost: number; paid: number; startDay: number; durationDays: number }
export interface InfraNetwork {
  /** Capacity index; 1.00 = the opening load. */
  capacity: number;
  /** Current and slow-average load index (1.00 = opening). */
  load: number;
  loadSlow: number;
  congested: boolean;
}
/** House price index (D-118): opening 100, with the opening references the fair-value model measures change against. */
export interface HousingState { index: number; oprRef: number; unemploymentRef: number; utilRef: number; loadRef: number }
export interface InfraState {
  nextId: number;
  openingGdpReal: number;
  openingLabour: number;
  /** Smoothed daily real GDP (annualised), fast and slow. */
  gdpFast: number;
  gdpSlow: number;
  nets: Record<import('../data/infrastructure').NetworkId, InfraNetwork>;
  builds: InfraBuild[];
  /** Sector capacity multipliers from today's overload; the next day's economy reads them. */
  mult: Record<SectorId, number>;
}
export interface BaselineSnapshot {
  profile: 'malaysia' | 'legacy-kl';
  /** National model generation: 1 = schema-5 calibration (no resource sector, no development budget);
   * 2 = resources/SOEs/commodities on the KL-era trend; 3 = national growth trend (D-055). */
  model: 1 | 2 | 3;
  /** New campaigns tax earnings with the progressive income-tax schedule (D-073). */
  pit?: boolean;
  /** New campaigns model fees, licences and fines as their own receipts line (D-073). */
  nonTax?: boolean;
  openingTreasury: number;
  openingDebt: number;
  realGdpAnnual: number;
  nominalGdpAnnual: number;
  publicNetWorth: number;
  employment: number;
  realDisposablePerCapita: number;
  rentBurden: number;
}

export type ScenarioId = 'balanced' | 'recession' | 'export-slump' | 'energy-shock';

// ---------------------------------------------------------------- world: commodities & partners
export type CommodityId = 'oil' | 'gas' | 'coal' | 'palm' | 'rubber' | 'rice' | 'wheat' | 'steel' | 'aluminium' | 'copper';
export type PartnerId = 'SG' | 'CN' | 'US' | 'EU' | 'JP' | 'ASEAN' | 'IN' | 'ROW';

export interface CommodityPolicy {
  fuelCeiling: number; // RM per litre for eligible buyers
  fuelEligible: number; // share of volume eligible for the ceiling price (0..1)
  wheatSubsidy: number; // share of wheat and rice import cost above reference paid by the treasury (0..1)
  steelSafeguard: number; // safeguard duty on imported steel (0..0.5)
  palmExportDuty: number; // export duty on dutiable crude palm oil (0..0.2)
}

export interface CommodityEpisode {
  id: number;
  templateId: string;
  commodity: CommodityId;
  title: string;
  startDay: number;
  endDay: number;
  shock: number; // log price shock at full strength
  volume: number; // log volume shock at full strength (palm only)
}

export interface PartnerState {
  ourTariff: number; // surcharge on imports from this partner, above existing conditions
  theirTariff: number; // surcharge the partner applies to Malaysian exports
  relations: number; // 0..100
  agreement: number; // deeper trade-agreement tiers concluded (0..2)
  negotiationDoneDay: number | null;
  retaliationDay: number | null; // day the partner next re-sets its tariff
  retaliationTarget: number;
}

export interface WorldState {
  enabled: boolean;
  rng: RngState;
  cycles: Record<string, number>; // commodity and partner AR(1) states
  prices: Record<CommodityId, number>; // index, 1 = reference
  gasIndex: number; // slow-moving gas/LNG price index (lags oil)
  palmVolume: number;
  rubberVolume: number;
  episodes: CommodityEpisode[];
  episodeLog: CommodityEpisode[];
  nextId: number;
  policy: CommodityPolicy;
  partners: Record<PartnerId, PartnerState>;
  /** Derived each day, read by the economy and companies. */
  exportAccess: number;
  importPriceIndex: number; // CES user-price index of non-commodity imports across partners
  importDutyShare: number; // share of that import bill collected as bilateral duty
  history: ({ t: number } & Record<CommodityId, number>)[];
  /** Quantities from the last settled day, used to pay next day's subsidy obligations. */
  lastWheatImports: number; // MYR of wheat imports at reference prices per day
  lastRiceImports: number;
  mtdPalmProfit: number; // plantation operating profit this month, taxed at close
  mtd: { fuelSubsidy: number; wheatSubsidy: number; palmDuty: number; steelDuty: number; bilateralDuty: number; resourceVa: number };
}

// ---------------------------------------------------------------- state-owned enterprises
export interface PetronasState {
  enabled: boolean;
  cash: number; // MYR
  debt: number; // MYR
  production: number; // upstream volume index (1 = opening)
  capexAnnual: number; // policy, MYR/yr
  capexAvg: number; // 365-day average actual capex, MYR/yr
  dividendAnnual: number; // policy, MYR/yr, paid monthly
  shares: Partial<Record<TickerId, number>>; // listed subsidiaries
  mtd: { revenue: number; upstreamVa: number; taxableProfit: number; pita: number; subsidiaryDividends: number; capex: number; dividend: number; profitAfterTax: number };
  history: { monthKey: number; revenue: number; pita: number; profitAfterTax: number; dividend: number; capex: number; production: number; cash: number; debt: number }[];
}

export interface KhazanahState {
  enabled: boolean;
  cash: number; // MYR
  shares: Partial<Record<TickerId, number>>;
  payout: number; // share of dividend income paid to the government
  accrued: number; // dividend income not yet paid on
  mtdIncome: number;
  history: { monthKey: number; income: number; dividend: number; nav: number }[];
  tx: { atMin: number; ticker: TickerId; side: 'buy' | 'sell'; shares: number; price: number; value: number }[];
}

export interface SoeState {
  petronas: PetronasState;
  khazanah: KhazanahState;
  /** Opening equity (PETRONAS book cash − debt + Khazanah NAV), so wealth counts only changes. */
  openingEquity: number;
}

// ---------------------------------------------------------------- fiscal rules
export interface FiscalRule {
  deficitCap: number; // share of GDP
  debtCap: number; // share of GDP
  goldenRule: boolean; // borrow only for development spending
}

export interface FiscalMonth {
  monthKey: number;
  revenue: number; // annualised, MYR
  outlays: number;
  deficit: number; // share of GDP, 12-month window
  primaryDeficit: number;
  currentBalance: number; // revenue − operating outlays − interest, share of GDP
  structuralDeficit: number;
  debt: number; // share of GDP
  target: number; // glide-path deficit target, share of GDP
  compliant: { deficit: boolean; debt: boolean; golden: boolean };
  credibility: number;
}

export interface FiscalState {
  developmentAnnual: number; // policy, MYR/yr
  publicCapital: number; // base-price MYR
  publicCapital0: number;
  rule: FiscalRule;
  credibility: number; // 0..100
  escape: { active: boolean; sinceMonth: number; justified: boolean } | null;
  openingDeficit: number; // share of GDP, anchors the glide path
  history: FiscalMonth[];
}

// ---------------------------------------------------------------- schema 9: policy levers, AI and FDI (D-059)
export type LeverId =
  | 'aiProgramme' | 'aiAdoptionCredit' | 'reskilling'
  | 'fdiIncentive' | 'fdiGreenLane'
  | 'minimumWage' | 'workerLevy' | 'workerFreeze'
  | 'exportConversion' | 'hotMoneyControls'
  | 'carbonTax' | 'greenIncentive' | 'buildProductivity'
  | 'hqRegime' | 'financialHub' | 'freeZones' | 'goldenVisa' | 'tourismDrive' | 'ringgitPush'
  // Fiscal reforms (D-114): pensions, subsidies and advanced taxes.
  | 'retirementAge' | 'pensionIndexation' | 'pensionMeansTest'
  | 'subsidyTargeting' | 'cashAid'
  | 'topBandSurcharge' | 'personalRelief' | 'capitalGainsTax' | 'wealthTax' | 'digitalLevy' | 'propertyGainsTax' | 'transactionTax'
  // Macroprudential tools and extra taxes (D-151).
  | 'ltvCap' | 'dsrCap' | 'ccyb' | 'propertyCreditLimit' | 'windfallTax' | 'sinTax' | 'rpgtHoldingYears'
  // Capital-flow tax, GLC levy, AML/FATF regime, deposit insurance and bank resolution (D-152).
  | 'withholdingTax' | 'glcDividendLevy' | 'amlSpending' | 'amlAct' | 'depositInsuranceLimit' | 'resolutionAct'
  // Regulated electricity tariff (D-154).
  | 'electricityTariff';

/** A lever's current setting and its phase cycle: announced → effective → ramping → full effect. */
export interface PolicyLever {
  value: number; // setting now in force (0 = off for toggles)
  from: number; // setting before the latest change (ramp starts here)
  announcedDay: number; // KL day the change was decided (-1 = opening setting)
  effectiveDay: number; // KL day the new setting starts to apply
  rampDays: number; // days from effective start to full effect
}

export interface PolicyState {
  enabled: boolean;
  levers: Record<LeverId, PolicyLever>;
  aiAdoption: number; // share of tasks using AI tools, economy-wide (0..1)
  aiEffective: number; // adoption already reflected in productivity (lags adoption ~9 months)
  greenCapital: number; // cumulative real green investment, MYR
  emissionsIndex: number; // 1 = opening CO2 per unit of real output × output
  foreignWorkers: number; // millions
  mtd: { carbonTax: number; workerLevy: number; fdiGrants: number; aiProgramme: number; reskilling: number; greenGrants: number; hubFees: number; hubSpend: number;
    /** Fiscal reforms (D-114), MYR this month: new-tax receipts, pension and subsidy bills saved, targeted cash aid paid. */
    reformTax: number; pensionSaved: number; subsidySaved: number; cashAid: number };
  lastMonth: PolicyState['mtd'];
}

export type FdiKind = 'datacentre' | 'semiconductor' | 'ev' | 'renewables' | 'hq';
export type FdiStatus = 'offered' | 'building' | 'operating' | 'declined' | 'withdrawn';
export interface FdiPledge {
  id: number;
  investor: TickerId;
  kind: FdiKind;
  sector: SectorId;
  title: string;
  amount: number; // MYR, total investment
  ask: number; // incentive the investor asks for, share of investment
  incentive: number; // incentive granted, share of investment
  jobs: number; // direct jobs once operating
  buildMonths: number;
  offeredDay: number;
  decideByDay: number;
  startDay: number;
  spent: number; // MYR disbursed so far
  status: FdiStatus;
}
export interface FdiMonth { monthKey: number; pledged: number; approved: number; realised: number; operatingStock: number; jobs: number; attractiveness: number; grants: number }
export interface FdiState {
  enabled: boolean;
  rng: RngState;
  nextId: number;
  pledges: FdiPledge[];
  mtd: { pledged: number; approved: number; realised: number; grants: number };
  history: FdiMonth[];
  /** Global standing (leaderboard) history: Malaysia's US$ GDP run rate and exports at each month close. */
  standing: { monthKey: number; gdpUsd: number; exportsUsd: number; myrPerUsd: number }[];
}
