import { FC } from 'react';
import { useRouter } from 'expo-router';
import { BookingFooterCTA } from '../booking/BookingFooterCTA';
import { formatRs } from '../../utils/offers';

interface ProceedFooterProps {
  total: number;
  itemCount: number;
  onProceed?: () => void;
}

/**
 * Unified sticky bottom footer for the Cart screen — matches Schedule, Address,
 * and Review & Confirm using BookingFooterCTA.
 */
export const ProceedFooter: FC<ProceedFooterProps> = ({
  total,
  itemCount,
  onProceed,
}) => {
  const router = useRouter();
  const isEnabled = itemCount > 0;

  const handleProceed = () => {
    if (!isEnabled) return;
    if (onProceed) {
      onProceed();
    } else {
      router.push('/booking/schedule' as any);
    }
  };

  return (
    <BookingFooterCTA
      label="Continue"
      caption={isEnabled ? 'Subtotal' : undefined}
      subtext={isEnabled ? formatRs(total) : 'Add a service to continue'}
      enabled={isEnabled}
      onPress={handleProceed}
      accessibilityLabel={`Continue to schedule, subtotal ${formatRs(total)}`}
      placement="inline"
    />
  );
};
