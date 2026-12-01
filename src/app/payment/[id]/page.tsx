import { PaymentPage } from '@/features/payment';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PaymentPage id={(await params).id} />;
}
