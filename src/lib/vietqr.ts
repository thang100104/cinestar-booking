// NAPAS247 transfer-to-account TLV, currency 704 (VND), CRC16/CCITT-FALSE.
// Account holder name is display metadata, not a field in the transfer QR standard.
import { assert } from './errors';
function tlv(tag: string, value: string) {
  assert(/^[\x20-\x7E]*$/.test(value) && value.length <= 99, 'Dữ liệu VietQR không hợp lệ.');
  return tag + String(value.length).padStart(2, '0') + value;
}
export function crc16(value: string) {
  let crc = 0xffff;
  for (const byte of Buffer.from(value, 'ascii')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
export function vietQrPayload(bankBin: string, account: string, amount: number, content: string) {
  assert(/^\d{6}$/.test(bankBin), 'Mã BIN ngân hàng phải có 6 chữ số.');
  assert(/^[a-zA-Z0-9]{1,19}$/.test(account), 'Số tài khoản phải có 1–19 chữ hoặc số.');
  assert(
    Number.isSafeInteger(amount) && amount > 0 && amount <= 2147483647,
    'Số tiền không hợp lệ.',
  );
  assert(/^[A-Z0-9 ]{1,50}$/.test(content), 'Nội dung chuyển khoản không hợp lệ.');
  const beneficiary = tlv('00', bankBin) + tlv('01', account);
  const provider = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const data =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', provider) +
    tlv('53', '704') +
    tlv('54', String(amount)) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', content)) +
    '6304';
  return data + crc16(data);
}
