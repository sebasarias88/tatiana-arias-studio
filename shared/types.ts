/** Types shared by the Worker (API) and the React app. Money is in whole pesos, instants are ISO UTC. */

export type DepositRule = 'inherit' | 'always' | 'never'
export type AppointmentStatus = 'pending' | 'confirmed' | 'arrived' | 'completed' | 'no_show' | 'cancelled'
export type DepositStatus = 'none' | 'pending' | 'received' | 'refunded' | 'forfeited'
export type PaymentMethod = 'cash' | 'nequi' | 'daviplata' | 'transfer' | 'card' | 'other'
export type OtherIncomeCategory = 'external_work' | 'product_sale' | 'class' | 'other'
export type ExpenseCategory = 'supplies' | 'rent' | 'utilities' | 'transport' | 'training' | 'equipment' | 'other'
export type TimeOffKind = 'block' | 'lunch' | 'day_off' | 'vacation' | 'personal'

export interface Category {
  id: string
  name: string
  sort: number
  active: boolean
}

export interface Service {
  id: string
  categoryId: string
  kind: 'service' | 'addon'
  name: string
  description: string | null
  price: number | null
  durationMin: number
  durationConfirmed: boolean
  retouchDays: number | null
  bookableOnline: boolean
  depositRule: DepositRule
  active: boolean
  sort: number
}

/** A one-off service Tatiana types in while booking (not in her catalog), e.g. "Tintura de cabello". */
export interface CustomServiceInput {
  name: string
  price: number
  durationMin: number
}

export interface WorkingRange {
  id: string
  weekday: number
  startMin: number
  endMin: number
}

export interface TimeOff {
  id: string
  startsAt: string
  endsAt: string
  kind: TimeOffKind
  note: string | null
}

export interface Client {
  id: string
  name: string
  phone: string
  birthday: string | null
  notes: string | null
  tags: string[]
  depositRule: DepositRule
  source: 'admin' | 'online' | 'import'
  createdAt: string
}

export interface ClientListItem extends Client {
  visits: number
  lastVisit: string | null
  nextAppointment: string | null
  noShows: number
}

export interface ClientDetail extends ClientListItem {
  totalSpent: number
  avgDaysBetween: number | null
  appointments: AppointmentSummary[]
  photos: AppointmentPhoto[]
}

export interface AppointmentServiceLine {
  serviceId: string | null
  name: string
  kind: 'service' | 'addon'
  price: number | null
  durationMin: number
}

export interface AppointmentSummary {
  id: string
  clientId: string
  clientName: string
  clientPhone: string
  startsAt: string
  endsAt: string
  status: AppointmentStatus
  source: 'admin' | 'online'
  expectedTotal: number | null
  depositRequired: boolean
  depositAmount: number | null
  depositStatus: DepositStatus
  clientNote: string | null
  internalNote: string | null
  /** Gift: not charged, not counted as income. */
  complimentary: boolean
  /** How many reference photos (designs the client sent) the appointment has. */
  referencePhotos: number
  publicToken: string
  services: AppointmentServiceLine[]
  paid: number
  messages: string[]
}

export interface Payment {
  id: string
  appointmentId: string | null
  clientId: string | null
  kind: 'service' | 'deposit' | 'refund'
  amount: number
  tip: number
  method: PaymentMethod
  note: string | null
  paidAt: string
}

export interface Expense {
  id: string
  category: ExpenseCategory
  description: string | null
  amount: number
  spentAt: string
}

export interface OtherIncome {
  id: string
  category: OtherIncomeCategory
  description: string | null
  amount: number
  method: PaymentMethod
  receivedAt: string
}

export interface MoneySummary {
  from: string
  to: string
  /** From appointments (services, deposits, refunds). */
  income: number
  tips: number
  /** Money from other work: a day's pay somewhere else, product sales… */
  otherIncome: number
  expenses: number
  profit: number
  byMethod: Record<string, number>
  topServices: { name: string; count: number; total: number }[]
  topClients: { id: string; name: string; total: number }[]
  completed: number
  noShows: number
  /** Completed gift appointments in the period and what they would have cost. */
  gifts: { count: number; value: number }
  payments: (Payment & { clientName: string | null })[]
  expenseList: Expense[]
  otherIncomeList: OtherIncome[]
  previous: { income: number; expenses: number; profit: number }
}

export interface GalleryItem {
  id: string
  key: string
  caption: string | null
  serviceId: string | null
  visible: boolean
  sort: number
}

export type AppointmentPhotoKind = 'result' | 'reference'

export interface AppointmentPhoto {
  id: string
  appointmentId: string
  key: string
  /** result = her finished work; reference = design the client sent (private). */
  kind: AppointmentPhotoKind
  createdAt: string
}

export interface Owner {
  id: string
  name: string
  email: string
}

/** Public, safe subset of the business shown on the booking page. */
export interface PublicCatalog {
  business: BusinessSettings
  booking: Pick<BookingSettings, 'maxDaysAhead' | 'clientCancelHours' | 'minNoticeHours'>
  policies: string
  deposits: { enabled: boolean; paymentInstructions: string | null }
  payments: PaymentAccount[]
  categories: Category[]
  services: Service[]
  hours: WorkingRange[]
  gallery: GalleryItem[]
  turnstileSiteKey: string | null
}

export interface PublicAppointment {
  token: string
  status: AppointmentStatus
  startsAt: string
  endsAt: string
  clientName: string
  services: AppointmentServiceLine[]
  expectedTotal: number | null
  complimentary: boolean
  depositRequired: boolean
  depositAmount: number | null
  depositStatus: DepositStatus
  canCancel: boolean
  business: BusinessSettings
  paymentInstructions: string | null
  payments: PaymentAccount[]
}

// ---------------------------------------------------------------- settings

export interface BusinessSettings {
  name: string
  tagline: string
  whatsapp: string
  instagram: string
  city: string
  address: string | null
  /** How to find the door: "casa esquinera de rejas blancas, timbre 2". */
  directions: string | null
  /** Optional Google Maps link to her exact pin (overrides the address for "Cómo llegar"). */
  mapsUrl: string | null
  /** Exact pin "lat,lng" (from a long-press in Google Maps). Wins over the address for the map. */
  coords: string | null
  googleReviewUrl: string | null
}

export interface BookingSettings {
  slotStepMin: number
  bufferMin: number
  minNoticeHours: number
  maxDaysAhead: number
  clientCancelHours: number
  maxPendingPerPhone: number
  remindUnconfirmedHours: number
  workOnHolidays: boolean
}

export interface DepositSeason {
  from: string // YYYY-MM-DD
  to: string
  label: string
}

export interface DepositSettings {
  enabled: boolean
  mode: 'fixed' | 'percent'
  value: number
  roundTo: number
  seasons: DepositSeason[]
  autoAlwaysAfterNoShows: number | null
  paymentInstructions: string | null
}

export type PaymentAccountType = 'nequi' | 'daviplata' | 'bancolombia' | 'llave' | 'bank' | 'other'

export interface PaymentAccount {
  id: string
  type: PaymentAccountType
  /** Bank name for "bank"/"other", or an optional nickname. */
  label: string | null
  number: string
  holder: string | null
  /** Stored QR image ("u/<uuid>"), shown on /pagar and shareable from the app. */
  qrKey: string | null
}

export interface PaymentSettings {
  accounts: PaymentAccount[]
}

export interface LoyaltySettings {
  enabled: boolean
  everyN: number
  rewardType: 'percent' | 'fixed'
  rewardValue: number
}

export interface GoalSettings {
  monthlyIncome: number | null
}

export interface PolicySettings {
  text: string
}

export type MessageKey =
  | 'confirm'
  | 'reminderDayBefore'
  | 'reminderSameDay'
  | 'depositRequest'
  | 'depositReceived'
  | 'rescheduled'
  | 'cancelled'
  | 'retouch'
  | 'birthday'
  | 'missYou'
  | 'review'
  | 'waitlist'
  | 'paymentRequest'

export type MessageTemplates = Record<MessageKey, string>

export interface NotificationSettings {
  newBooking: boolean
  cancelled: boolean
  waitlist: boolean
  morningSummary: boolean
  pendingReminder: boolean
  eveningReminder: boolean
}

export interface Settings {
  notifications: NotificationSettings
  payments: PaymentSettings
  business: BusinessSettings
  booking: BookingSettings
  deposits: DepositSettings
  loyalty: LoyaltySettings
  goals: GoalSettings
  policies: PolicySettings
  messages: MessageTemplates
}

export interface Bootstrap {
  owner: Owner
  settings: Settings
  categories: Category[]
  services: Service[]
  hours: WorkingRange[]
  holidayOverrides: Record<string, boolean>
}

export interface TodayData {
  day: string
  pending: AppointmentSummary[]
  today: AppointmentSummary[]
  tomorrow: AppointmentSummary[]
  incomeToday: number
  birthdays: { id: string; name: string; phone: string; birthday: string }[]
  retouch: { id: string; name: string; phone: string; lastVisit: string; service: string; dueDay: string }[]
  missingPrices: number
  unconfirmedDurations: number
  lowSupplies: { id: string; name: string; stock: number; unit: string }[]
  /** Waitlist entries whose day has free time again. */
  waitlistWithSpace: WaitlistEntry[]
  waitlistCount: number
}

export type WaitlistStatus = 'waiting' | 'notified' | 'booked' | 'closed'

export interface WaitlistEntry {
  id: string
  name: string
  phone: string
  day: string
  serviceIds: string[]
  services: string[]
  note: string | null
  status: WaitlistStatus
  createdAt: string
  /** The day has free time for her services right now. */
  hasSpace: boolean
  clientId: string | null
}

export interface Supply {
  id: string
  name: string
  unit: string
  stock: number
  minStock: number
  unitCost: number | null
  notes: string | null
  /** stock at or below the minimum */
  low: boolean
  lastPurchase: string | null
}

export type SupplyMovementReason = 'purchase' | 'use' | 'adjust'

export interface SupplyMovement {
  id: string
  qty: number
  reason: SupplyMovementReason
  note: string | null
  at: string
  expenseAmount: number | null
}

export interface CountRow {
  label: string
  n: number
}

export interface VisitsSummary {
  from: string
  to: string
  visitors: number
  pageViews: number
  byDay: { day: string; n: number }[]
  sources: CountRow[]
  cities: CountRow[]
  devices: CountRow[]
  sections: CountRow[]
  servicesPicked: CountRow[]
  funnel: { step: string; n: number }[]
  whatsappClicks: number
  directionsClicks: number
}

export interface StorageSummary {
  database: { bytes: number; limit: number }
  photos: { bytes: number; limit: number; files: number }
  counts: { clients: number; appointments: number; payments: number; visits: number; galleryPhotos: number; appointmentPhotos: number; messages: number }
  oldestVisit: string | null
}
