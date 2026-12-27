import { Page } from '@familyadmin/shared/design/Page';
import { TripForm } from '@/components/travel/TripForm';

export default function NewTripPage() {
  return (
    <Page narrow title="Reise planen" back={{ label: 'Reisen', href: '/travel' }}>
      <TripForm />
    </Page>
  );
}
