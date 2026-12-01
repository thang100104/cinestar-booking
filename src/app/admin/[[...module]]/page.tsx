import { Admin } from '@/features/admin';
export default async function Page({ params }: { params: Promise<{ module?: string[] }> }) {
  return <Admin module={(await params).module?.[0] || 'dashboard'} />;
}
