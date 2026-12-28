export type DeliveryStatus =
  | 'pending'
  | 'on_the_way'
  | 'delivered'
  | 'failed'
  | 'canceled_under_21'
  | 'canceled_client_rejected'

export interface CourierProfile {
  id: string
  fullName: string
  phone: string
  email: string
  vehicle?: string
}

export interface Order {
  id: string
  orderUuid?: string
  customerName: string
  customerPhone: string
  businessId?: number
  businessName?: string
  businessAddress?: string
  address: string
  notes?: string
  status: DeliveryStatus
  statusCode?: number
  statusName?: string
  deliveryPrice?: number
  /** Чаевые курьеру */
  courierTips?: number
  totalCost?: number
  eta?: string
  latitude?: number
  longitude?: number
  businessCity?: number
  deliveryAddressName?: string
  deliveryAddressCoordinates?: {
    lat: number
    lon: number
  }
  deliveryAddressDetails?: {
    apartment?: string
    entrance?: string
    floor?: string
    comment?: string
  }
  paymentTypeName?: string
  statusHistory?: Array<{
    status: number
    statusName: string
    timestamp?: string
  }>
  items?: Array<{
    relationId?: number
    itemId?: number
    name?: string
    description?: string
    image?: string
    amount?: number
    price?: number
    unit?: string
    originalPrice?: number
    totalCost?: number
  }>
  itemsCount?: number
  costSummary?: {
    itemsTotal?: number
    deliveryPrice?: number
    deliveryServiceFee?: number
    serviceFee?: number
    bonusUsed?: number
    subtotal?: number
    totalSum?: number
    discount?: number
    finalTotal?: number
  }
  extra?: string
  createdAt?: string
  bonus?: number
  updatedAt: string
}

export interface AuthUser {
  id: string
  name: string
  phoneOrEmail: string
}

export interface ApiResponse<T> {
  success: boolean
  data: T
  message?: string
  error?: {
    message?: string
  }
}

export type CourierAccessStatus = 'NOT_REQUESTED' | 'PENDING' | 'REJECTED' | 'APPROVED'

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export interface CourierAccessRequest {
  request_id: number
  telegram_user_id: string
  telegram_username?: string | null
  full_name: string
  phone: string
  birth_date?: string | null
  iin?: string | null
  city?: string | null
  address?: string | null
  vehicle_type?: string | null
  has_own_vehicle?: boolean | null
  vehicle_make?: string | null
  vehicle_model?: string | null
  vehicle_year?: number | null
  vehicle_color?: string | null
  vehicle_plate?: string | null
  vehicle_volume_liters?: number | null
  driver_license_number?: string | null
  driver_license_categories?: string | null
  document_type?: string | null
  document_number?: string | null
  emergency_contact_name?: string | null
  emergency_contact_phone?: string | null
  experience_years?: number | null
  preferred_work_area?: string | null
  availability?: string | null
  comment?: string | null
  extra_data?: JsonValue | null
  has_tech_passport_photo?: boolean
  has_driver_license_photo?: boolean
  status: CourierAccessStatus
  rejection_reason?: string | null
  reviewed_at?: string | null
  created_at: string
}

export interface TelegramCourier {
  courier_id: number
  login: string
  name: string
  access_level: string
  telegram_user_id: string
  telegram_username?: string | null
}

export interface CourierTelegramAccessData {
  status: CourierAccessStatus
  request: CourierAccessRequest | null
  employee: TelegramCourier | CourierEmployee | null
}

export interface CourierTelegramRequestAccessBody {
  full_name: string
  phone: string
  birth_date?: string
  iin?: string
  city?: string
  address?: string
  vehicle_type?: string
  has_own_vehicle?: boolean
  vehicle_make?: string
  vehicle_model?: string
  vehicle_year?: number
  vehicle_color?: string
  vehicle_plate?: string
  vehicle_volume_liters?: number
  driver_license_number?: string
  driver_license_categories?: string
  document_type?: string
  document_number?: string
  emergency_contact_name?: string
  emergency_contact_phone?: string
  experience_years?: number
  preferred_work_area?: string
  availability?: string
  comment?: string
  extra_data?: JsonValue
}

export interface CourierAccessRequestPayload {
  body: CourierTelegramRequestAccessBody
  tech_passport_photo?: File | null
  driver_license_photo?: File | null
}

export interface CourierTelegramLoginData {
  token: string
  courier: TelegramCourier
  is_new_link: boolean
}

export interface CancelOrderData {
  order_id: number
  order_uuid?: string
  previous_status?: number
  /** true — повторная отмена (офлайн-очередь/двойной тап), сервер ничего не менял */
  already_canceled?: boolean
  new_status: {
    status: number
    // В идемпотентном ответе (already_canceled) приходит только status
    status_name?: string
    timestamp?: string
    isCanceled?: number
  }
}

/** Ответ POST /courier/orders/:id/take (already_taken — заказ уже у этого курьера). */
export interface TakeOrderData {
  order_id: number
  already_taken?: boolean
  new_status?: { status: number; status_name?: string; timestamp?: string }
}

/** Ответ POST /courier/orders/:id/deliver (already_delivered — заказ уже доставлен). */
export interface DeliverOrderData {
  order_id: number
  already_delivered?: boolean
  new_status?: { status: number; status_name?: string; timestamp?: string }
  /** Есть, если включено подтверждение кодом: код ушёл клиенту в WhatsApp, заказ в статусе 31. */
  delivery_confirmation?: { expires_at?: string; ttl_seconds?: number }
}

/** Результат действия над заказом: alreadyDone — повтор, сервер вернул успех без изменений. */
export interface OrderActionResult {
  alreadyDone: boolean
  message?: string
  /** «Вручил» не завершил заказ: клиенту отправлен код, курьер должен его ввести (статус 31). */
  awaitingCode?: boolean
}

export type ReleaseReasonCode =
  | 'wrong_order'
  | 'breakdown'
  | 'shift_ended'
  | 'health_issue'
  | 'route_issue'
  | 'store_delay'
  | 'emergency'
  | 'other'

export interface ReleaseReason {
  code: ReleaseReasonCode
  label: string
}

export interface ReleaseOrderBody {
  reason: ReleaseReasonCode
  comment?: string
}

export interface CourierEmployee {
  employee_id?: number
  courier_id?: number
  login: string
  name?: string
  access_level: string
  workforce_employee_id?: string
  telegram_user_id?: string
  telegram_username?: string | null
  /** Особые права в приложении, например shift_settlements — расчёт по сменам всех курьеров. */
  permissions?: string[]
}

export interface CourierProfileData {
  employee: CourierEmployee
}

export interface CourierProfileCity {
  city_id: number
  name: string
}

/** Профиль из /courier/profile (GET отдаёт текущий, PATCH — обновлённый). */
export interface CourierProfileInfo {
  employee_id: number
  city: CourierProfileCity | null
  vehicle_plate: string | null
  vehicle_volume_liters: number | null
  tech_passport_photo_url: string | null
  driver_license_photo_url: string | null
  last_line_at: string | null
  is_actual: boolean
  days_inactive?: number
  active_days_threshold?: number
  created_at?: string
  updated_at?: string
}

/**
 * Частичное обновление профиля: передаются только изменённые поля.
 * `null` у city_id / vehicle_plate / vehicle_volume_liters отвязывает или очищает поле.
 * Фото передаётся только файлом (multipart), удалить существующее нельзя — только перезаписать.
 */
export interface CourierProfileUpdatePayload {
  city_id?: number | null
  vehicle_plate?: string | null
  vehicle_volume_liters?: number | null
  tech_passport_photo?: File
  driver_license_photo?: File
}

export interface City {
  city_id: number
  name: string
}

export interface CitiesData {
  cities: City[]
  total: number
}

export interface CourierLocation {
  lat: number
  lon: number
  updated_at: string
}

export interface CourierLocationData {
  employee_id: number
  location: CourierLocation | null
}

export interface SaveCourierLocationBody {
  lat: number
  lon: number
}

export interface SaveCourierLocationData {
  employee_id: number
  employee_name: string
  location: CourierLocation
}

export type ShiftStatus = 'ACTIVE' | 'CLOSED'

export interface CourierShift {
  id: string
  employeeId: string
  startedAt: string
  endedAt: string | null
  status: ShiftStatus
  /** Когда активная смена закроется автоматически (лимит длительности на бэкенде) */
  expiresAt?: string | null
}

export interface ShiftActionData {
  employeeId: string
  shift: CourierShift
}

/** Итоги документа смены (суммы, закреплённые при закрытии смены). */
export interface ShiftDocumentTotals {
  ordersCount: number
  deliveredOrders: number
  creditedCancellations: number
  autoClosedOrders: number
  deliveryEarnings: number
  tipsAmount: number
  payoutTotal: number
  cashOrdersCount: number
  cashAmount: number
  /** Наличные − выплата: > 0 — курьер сдаёт в кассу, < 0 — касса доплачивает. */
  offset: number
  courierToDeposit: number
  companyToPay: number
}

export interface ShiftDocumentOrder {
  orderId: number
  businessName: string | null
  status: number | null
  statusName: string | null
  paymentType: string | null
  isCash: boolean
  deliveryPay: number
  tips: number
  payout: number
  cashAmount: number
  /** Заказ закрыт автоматически через 12 ч: курьеру без оплаты. */
  autoClosed: boolean
}

export interface ShiftDocumentPendingOrder {
  orderId: number
  businessName: string | null
  status: number | null
  statusName: string | null
}

export interface ShiftDocumentRelated {
  documentId: number
  title: string
  createdAt: string | null
}

/** Строка списка документов смен. */
export interface ShiftDocumentSummary {
  documentId: number
  title: string
  shiftId: number | null
  courierName: string | null
  sequence: number
  isSupplement: boolean
  shiftStartedAt: string | null
  shiftEndedAt: string | null
  createdAt: string | null
  totals: ShiftDocumentTotals
  pendingOrdersCount: number
}

export interface ShiftDocument extends ShiftDocumentSummary {
  orders: ShiftDocumentOrder[]
  pendingOrders: ShiftDocumentPendingOrder[]
  relatedDocuments: ShiftDocumentRelated[]
}

export interface ShiftDocumentsListData {
  documents: ShiftDocumentSummary[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

/** Результат закрытия смены: документ может не сформироваться (тогда null — бэкенд повторит позже). */
export interface StopShiftResult {
  document: ShiftDocument | null
  message: string | null
}

export interface BackendShiftDocumentTotals {
  orders_count?: number
  delivered_orders?: number
  credited_cancellations?: number
  auto_closed_orders?: number
  delivery_earnings?: number
  tips_amount?: number
  payout_total?: number
  cash_orders_count?: number
  cash_amount?: number
  offset?: number
  courier_to_deposit?: number
  company_to_pay?: number
}

export interface BackendShiftDocumentSummary {
  document_id: number | string
  title?: string | null
  shift_id?: number | string | null
  courier?: { courier_id?: number; name?: string | null } | null
  sequence?: number | null
  is_supplement?: boolean | null
  shift_started_at?: string | null
  shift_ended_at?: string | null
  created_at?: string | null
  totals?: BackendShiftDocumentTotals | null
  pending_orders_count?: number | null
}

export interface BackendShiftDocument extends BackendShiftDocumentSummary {
  orders?: Array<{
    order_id: number | string
    business_name?: string | null
    status?: number | null
    status_name?: string | null
    payment_type?: string | null
    is_cash?: boolean | null
    delivery_pay?: number | null
    tips?: number | null
    payout?: number | null
    cash_amount?: number | null
    auto_closed?: boolean | null
  }> | null
  pending_orders?: Array<{
    order_id: number | string
    business_name?: string | null
    status?: number | null
    status_name?: string | null
  }> | null
  related_documents?: Array<{
    document_id: number | string
    title?: string | null
    created_at?: string | null
  }> | null
}

export interface ShiftsListData {
  employeeId: string
  shifts: CourierShift[]
  total: number
}

export interface ShiftDeliverySummary {
  shiftId: string
  deliveries: number
  /** Доставка + чаевые */
  earnings: number
  tips: number
  avgDeliveryPrice: number
}

export interface PaymentTypeStat {
  paymentTypeId: number
  paymentTypeName: string | null
  canceled: number
  notCanceled: number
  canceledAmount: number
  notCanceledAmount: number
  totalAmount: number
}

export interface PaymentStatsPeriod {
  startDate: string
  endDate: string
}

export interface ShiftPaymentReportSummary {
  totalShifts: number
  closedShifts: number
  unfinishedShifts: number
  totalOrders: number
  totalAmount: number
}

export interface ShiftPaymentReportShift {
  shift: {
    id: string
    startedAt: string
    endedAt: string | null
    status: ShiftStatus
    isClosed: boolean
  }
  period: PaymentStatsPeriod
  paymentTypes: PaymentTypeStat[]
  orders: Array<{
    orderId: number
    paymentTypeId: number | null
    paymentTypeName: string | null
    isCanceled: boolean
    amountTotal: number
    deliveryServiceFee: number
    deliveryCost: number
  }>
  totals: {
    ordersCount: number
    totalAmount: number
  }
}

export interface ShiftPaymentReportData {
  courierId: number
  employeeId: string
  requestedShiftId: string | null
  generatedAt: string
  summary: ShiftPaymentReportSummary
  shifts: ShiftPaymentReportShift[]
}

export interface BackendPaymentTypeStat {
  payment_type_id: number
  payment_type_name: string | null
  canceled: number
  not_canceled: number
  canceled_amount?: number
  not_canceled_amount?: number
  total_amount?: number
}

export interface BackendShiftPaymentReportData {
  courier_id?: number
  employeeId?: string
  requested_shift_id?: string | null
  generated_at?: string
  summary: {
    total_shifts: number
    closed_shifts: number
    unfinished_shifts: number
    total_orders: number
    total_amount: number
  }
  shifts: Array<{
    shift: {
      id: number | string
      started_at: string
      ended_at: string | null
      status: ShiftStatus
      is_closed: boolean
    }
    period: {
      start_date: string
      end_date: string
    }
    payment_types: BackendPaymentTypeStat[]
    orders: Array<{
      order_id: number
      payment_type_id: number | null
      payment_type_name: string | null
      is_canceled: boolean
      amount_total?: number
      delivery_service_fee?: number
      delivery_cost?: number
    }>
    totals: {
      orders_count: number
      total_amount: number
    }
  }>
}

export interface BackendDeliveryOrder {
  order_id: number
  order_uuid: string | null
  business?: {
    business_id: number
    name: string
    address?: string
    coordinates?: {
      lat: number
      lon: number
    }
    city?: number
  }
  user?: {
    user_id: number
    name: string
    phone?: string
    phone_number?: string
  }
  delivery_address?: {
    address_id: number
    name?: string
    address: string
    coordinates?: {
      lat: number
      lon: number
    }
    details?: {
      apartment?: string
      entrance?: string
      floor?: string
      comment?: string
    }
  }
  delivery_type?: string | null
  delivery_date?: string | null
  payment_type?: {
    payment_type_id: number
    name: string
  }
  delivery_price?: number
  /** Чаевые курьеру (только в доставленных заказах) */
  courier_tips?: number
  total_cost?: number
  status?: {
    status: number
    status_name: string
  }
  current_status?: {
    status: number
    status_name: string
    timestamp?: string
    isCanceled?: number
  }
  items_count?: number
  extra?: string
  created_at?: string
  bonus?: number
}

export interface MyDeliveriesData {
  orders: BackendDeliveryOrder[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNext: boolean
    hasPrev: boolean
  }
}

export interface AvailableOrdersData {
  orders: BackendDeliveryOrder[]
  pagination: MyDeliveriesData['pagination']
}

export interface DeliveredOrdersStatistics {
  total_delivered: number
  total_credited_cancellations?: number
  /** Доставка + чаевые */
  total_earnings: number
  /** Чаевые курьеру (входят в total_earnings); старый бэкенд поле не присылает */
  total_tips?: number
  avg_delivery_price: number
}

export interface DeliveredOrdersShift {
  shift_id: number
  started_at: string
  ended_at: string | null
  source: 'local' | 'workforce'
}

export interface DeliveredOrdersData {
  orders: BackendDeliveryOrder[]
  statistics: DeliveredOrdersStatistics
  period?: {
    start_date: string
    end_date: string
  }
  shift?: DeliveredOrdersShift
  pagination: MyDeliveriesData['pagination']
}

export interface BackendOrderStatusHistory {
  status: number
  status_name: string
  timestamp?: string
  created_at?: string
}

export interface BackendOrderItem {
  relation_id?: number
  item_id?: number
  name?: string
  description?: string
  img?: string
  amount?: number
  unit?: string
  original_price?: number
  total_cost?: number
  quantity?: number
  price?: number
  options?: Array<{
    option_id?: number
    name?: string
    value?: string
    price?: number
  }>
}

export interface BackendOrderCostSummary {
  items_total?: number
  products_total?: number
  delivery_price?: number
  delivery_service_fee?: number
  service_fee?: number
  bonus_used?: number
  subtotal?: number
  total_sum?: number
  discount?: number
  final_total?: number
}

export interface BackendOrderDetailsData {
  order: BackendDeliveryOrder & {
    status_history?: BackendOrderStatusHistory[]
    items?: BackendOrderItem[]
    cost_summary?: BackendOrderCostSummary
  }
}

// ---------------------------------------------------------------------------
// Расчёт по сменам всех курьеров (право shift_settlements)
// ---------------------------------------------------------------------------

/** open — идёт; fixed — всё закреплено; pending_orders — есть незавершённые заказы;
 *  awaiting_document — закрыта, документ ещё формируется; legacy — до введения документов. */
export type TeamShiftSettlementState = 'open' | 'fixed' | 'pending_orders' | 'awaiting_document' | 'legacy'

export interface TeamCourierRef {
  courierId: number
  name: string | null
}

export interface TeamShiftRow {
  shiftId: number
  courier: TeamCourierRef
  startedAt: string | null
  endedAt: string | null
  isOpen: boolean
  durationMinutes: number
  documentsCount: number
  pendingOrdersCount: number
  settlementState: TeamShiftSettlementState
  /** null — документа ещё нет */
  totals: ShiftDocumentTotals | null
}

export interface TeamShiftsListData {
  shifts: TeamShiftRow[]
  page: number
  totalPages: number
  total: number
}

export interface TeamCourierSummary {
  courier: TeamCourierRef
  shiftsCount: number
  openShifts: number
  shiftsWithoutDocuments: number
  workedMinutes: number
  totals: ShiftDocumentTotals
  bonuses: number
  deductions: number
  netPayout: number
}

export interface TeamShiftsSummaryData {
  couriers: TeamCourierSummary[]
  totals: ShiftDocumentTotals & { shiftsCount: number; workedMinutes: number; netPayout: number }
}

export interface TeamShiftReport {
  shiftId: number
  courier: TeamCourierRef
  startedAt: string | null
  endedAt: string | null
  isOpen: boolean
  durationMinutes: number
  settlementState: TeamShiftSettlementState
  fixedTotals: ShiftDocumentTotals
  expectedTotals: ShiftDocumentTotals
  /** Заказы, ещё не закреплённые документом; null — всё закреплено */
  preview: {
    totals: ShiftDocumentTotals
    orders: ShiftDocumentOrder[]
    pendingOrders: ShiftDocumentPendingOrder[]
  } | null
  documents: ShiftDocument[]
}
