import { userProfilePath } from '@sytime/shared';
import type { ReactNode } from 'react';
import { useSession } from '../lib/session';
import { SiteLink } from './SiteLink';

export function PersonLink({
  id,
  username,
  children,
  className,
}: {
  id?: number | null;
  username?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const { user } = useSession();
  const href =
    id && user?.id === id
      ? '/profile'
      : id || username
        ? userProfilePath({ id, username })
        : '';
  return href ? (
    <SiteLink href={href} className={className}>
      {children}
    </SiteLink>
  ) : (
    <span className={className}>{children}</span>
  );
}
