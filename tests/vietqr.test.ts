import { describe, expect, it } from 'vitest';
import { crc16, vietQrPayload } from '@/lib/vietqr';
import { paymentSettingsSchema, reviewBankSchema } from '@/services/bank-transfer';
import { storePaymentImage } from '@/lib/payment-images';
function parse(value: string) {
  const result: Record<string, string> = {};
  for (let i = 0; i < value.length;) {
    const tag = value.slice(i, i + 2),
      length = Number(value.slice(i + 2, i + 4));
    const part = value.slice(i + 4, i + 4 + length);
    expect(part.length).toBe(length);
    expect(result[tag]).toBeUndefined();
    result[tag] = part;
    i += length + 4;
  }
  return result;
}
describe('VietQR TLV và validation', () => {
  it('Giới hạn cả body chunked không có Content-Length và chặn ảnh giả mạo', async () => {
    await expect(
      storePaymentImage(
        new Request('http://localhost/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'multipart/form-data; boundary=test' },
          body: new Blob([new Uint8Array(4 * 1024 * 1024 + 1)]),
        }),
        true,
      ),
    ).rejects.toMatchObject({ status: 413 });
    const form = new FormData();
    form.append('file', new File(['<svg/>'], 'test.png', { type: 'image/png' }));
    await expect(
      storePaymentImage(
        new Request('http://localhost/upload', { method: 'POST', body: form }),
        true,
      ),
    ).rejects.toThrow('Chỉ hỗ trợ');
  });
  it('CRC16/CCITT-FALSE đúng vector chuẩn và payload VietQR công bố', () => {
    expect(crc16('123456789')).toBe('29B1');
    const example =
      '00020101021238540010A00000072701240006970436011000000000000208QRIBFTTA53037045405500005802VN62150811Chuyen tien6304';
    expect(crc16(example)).toBe('0CA2');
  });
  it('QR chứa BIN, số tài khoản, số tiền VNĐ và tham chiếu đơn; CRC bao gồm tag 6304', () => {
    const qr = vietQrPayload('970436', '0000000000', 100000, 'CS123 PAY456');
    const tags = parse(qr),
      provider = parse(tags['38']),
      account = parse(provider['01']);
    expect(tags['01']).toBe('12');
    expect(tags['53']).toBe('704');
    expect(tags['58']).toBe('VN');
    expect(provider['00']).toBe('A000000727');
    expect(provider['02']).toBe('QRIBFTTA');
    expect(account).toEqual({ '00': '970436', '01': '0000000000' });
    expect(tags['54']).toBe('100000');
    expect(parse(tags['62'])['08']).toBe('CS123 PAY456');
    expect(tags['63']).toBe(crc16(qr.slice(0, -4)));
  });
  it('Từ chối tiền thập phân, số âm, BIN/tài khoản/nội dung sai', () => {
    for (const amount of [-1, 0, 1.2, NaN, 2147483648])
      expect(() => vietQrPayload('970436', '123456', amount, 'CS123')).toThrow();
    expect(() => vietQrPayload('97043', '123456', 1000, 'CS123')).toThrow();
    expect(() => vietQrPayload('970436', 'abc<script>', 1000, 'CS123')).toThrow();
    expect(() => vietQrPayload('970436', '123456', 1000, 'nội dung')).toThrow();
  });
  it('QR cố định phải có ảnh nội bộ; xác nhận phải khai báo đã đối chiếu sao kê', () => {
    expect(
      paymentSettingsSchema.safeParse({
        enabled: true,
        bankBin: '970436',
        bankName: 'Test Bank',
        accountNumber: '0000000000',
        accountName: 'TEST ONLY',
        qrMode: 'STATIC',
        staticQrUrl: null,
        instructions: '',
      }).success,
    ).toBe(false);
    expect(
      reviewBankSchema.safeParse({
        outcome: 'confirm',
        amount: 100000,
        bankReference: 'TX123',
        note: 'Đã đối soát',
        verified: false,
      }).success,
    ).toBe(false);
  });
});
