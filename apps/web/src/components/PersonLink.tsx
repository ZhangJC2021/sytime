import type { ReactNode } from 'react';
import { SiteLink } from './SiteLink';

export function PersonLink({
  id,
  children,
  className,
}: {
  id?: number | null;
  children: ReactNode;
  className?: string;
}) {
  return id ? (
    <SiteLink href={`/user.html?id=${id}`} className={className}>
      {children}
    </SiteLink>
  ) : (
    <span className={className}>{children}</span>
  );
}
