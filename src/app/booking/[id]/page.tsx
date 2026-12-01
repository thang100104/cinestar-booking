import { Booking } from '@/features/booking';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Booking id={(await params).id} />;
}
