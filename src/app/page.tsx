import { Home } from '@/features/home';
import { homeData } from '@/services/catalog';
import type { HomeData } from '@/types/api';
export const dynamic = 'force-dynamic';
export default async function Page() {
  const data = await homeData();
  return <Home data={JSON.parse(JSON.stringify(data)) as HomeData} />;
}
