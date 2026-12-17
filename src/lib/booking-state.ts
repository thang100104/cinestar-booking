export function remainingHoldSeconds(expiresAt: string, now = Date.now()) {
  const deadline = Date.parse(expiresAt);
  return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
}

export function canSelectSeat(status: string, owned: boolean) {
  return status === 'AVAILABLE' || (status === 'HELD' && owned);
}

export const paymentEventLabels: Record<string, string> = {
  BOOKING_CREATED: 'Đã tạo đơn đặt vé',
  BOOKING_EXPIRED: 'Đơn đã hết hạn giữ ghế',
  BOOKING_CANCELLED: 'Đã hủy đơn',
  BOOKING_REFUND_REQUESTED: 'Đã yêu cầu hủy và hoàn tiền',
  PAYMENT_CREATED: 'Đã tạo giao dịch thanh toán',
  PAYMENT_FAILED: 'Giao dịch không thành công',
  PAYMENT_EXPIRED: 'Giao dịch đã hết hạn',
  PAYMENT_SUCCEEDED: 'Thanh toán được xác nhận, vé đã phát hành',
  PAYMENT_REFUND_PENDING: 'Đã ghi nhận tiền, chờ đối soát hoàn tiền',
  TICKET_ISSUANCE_FAILED: 'Không thể phát hành vé, đã chuyển đối soát hoàn tiền',
  BANK_TRANSFER_DECLARED: 'Đã gửi yêu cầu kiểm tra chuyển khoản',
  BANK_RECEIPT_SUBMITTED: 'Đã gửi biên lai chuyển khoản',
  BANK_PAYMENT_CONFIRMED: 'Admin đã đối chiếu tiền nhận được',
  BANK_PAYMENT_REJECTED: 'Admin đã từ chối yêu cầu chuyển khoản',
  REFUND_RECONCILED: 'Admin đã xác nhận hoàn tiền',
  PAYMENT_REFUNDED: 'Admin đã xác nhận hoàn tiền',
};
