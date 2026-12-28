import type { Metadata } from 'next';
import { DeliveryWorkspace } from '@/components/DeliveryWorkspace';

interface DeliveryPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: DeliveryPageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Delivery #${id} — Logistiq`,
    description: 'Confirm your exact gate pin & landmark photo, or open rider navigation and offline net profit co-pilot.',
  };
}

export default async function DeliveryPage({ params }: DeliveryPageProps) {
  const { id } = await params;
  return <DeliveryWorkspace id={id} />;
}
