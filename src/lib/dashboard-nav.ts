export type DashboardNavIcon = 'dashboard' | 'composer' | 'analytics' | 'feed';

export type DashboardNavItem = {
  label: string;
  href: string;
  icon: DashboardNavIcon;
};

export const dashboardNav: DashboardNavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
  { label: 'Composer', href: '/dashboard/composer', icon: 'composer' },
  { label: 'Analytics', href: '/dashboard/analytics', icon: 'analytics' },
  { label: 'Feed', href: '/dashboard/feed', icon: 'feed' },
];
