import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Baby,
  Bell,
  BookOpen,
  Bus,
  Calendar,
  CalendarOff,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  Fingerprint,
  HeartHandshake,
  ShieldAlert,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Network,
  Palette,
  PenLine,
  PieChart,
  Settings,
  Sparkles,
  UserCircle2,
  UserCog,
  Users,
} from "lucide-react";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BrandLockup } from "@/components/brand";
import { ReadOnlyBanner } from "@/components/kit";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { DEMO_MODE } from "@/lib/demo-mode";
import {
  LEADERSHIP,
  ROLE_LABELS,
  canOpen,
  homeFor,
  isCentralRole,
  membershipRoleLabel,
  useSchoolContext,
  useSchoolWritable,
} from "@/hooks/use-school";
import { useWorkspace } from "@/hooks/use-workspace";
import { supabase } from "@/integrations/supabase/client";

type NavLeaf = { label: string; to?: string; icon: React.ElementType; soon?: boolean };
type NavGroup = { group: string; items: NavLeaf[] };

const schoolNav: NavGroup[] = [
  {
    group: "Centre Director",
    items: [
      { label: "Overview", to: "/principal", icon: LayoutDashboard },
      { label: "Classrooms & Age Groups", to: "/classes", icon: Calendar },
      { label: "Children", to: "/students", icon: Baby },
      { label: "Admissions", to: "/admissions", icon: Network },
      { label: "Curriculum & Activities", to: "/activities", icon: Palette },
      { label: "Child Development", to: "/development", icon: Sparkles },
      { label: "Operations & Safety", to: "/operations", icon: ShieldAlert },
      { label: "Attendance & Pickup", to: "/attendance", icon: ClipboardCheck },
      { label: "Staff & Teachers", to: "/staff", icon: UserCog },
      { label: "Parents & Updates", to: "/parents", icon: Users },
      { label: "Communication", to: "/communication", icon: MessageSquare },
      { label: "Notices", to: "/notices", icon: Megaphone },
      { label: "Fees & Finance", to: "/finance", icon: IndianRupee },
      { label: "Leaves", to: "/leaves", icon: CalendarOff },
      { label: "Biometric", to: "/attendance/biometric", icon: Fingerprint },
      { label: "Reports", to: "/reports", icon: PieChart },
      { label: "Settings", to: "/settings", icon: Settings },
      { label: "Support", to: "/support", icon: LifeBuoy },
    ],
  },
];

const nav: NavGroup[] = schoolNav;

const centralNav: NavGroup[] = [
  {
    group: "Network",
    items: [
      { label: "Network Overview", to: "/dashboard", icon: LayoutDashboard },
      { label: "Master Franchises", to: "/admin/master-franchises", icon: Network },
      { label: "Franchises", to: "/admin/franchises", icon: Network },
      { label: "Schools", to: "/admin/schools", icon: GraduationCap },
    ],
  },
  {
    group: "Administration",
    items: [
      { label: "Users & Access", to: "/admin/users", icon: UserCog },
      { label: "Network Reports", to: "/admin/reports", icon: PieChart },
      { label: "Onboarding & Approvals", to: "/admin/onboarding", icon: ClipboardCheck },
      { label: "Audit Logs", to: "/admin/audit", icon: ClipboardList },
      { label: "Settings", to: "/admin/settings", icon: Settings },
    ],
  },
];

const franchiseNav: NavGroup[] = [
  {
    group: "Franchise",
    items: [
      { label: "Overview", to: "/franchise/dashboard", icon: LayoutDashboard },
      { label: "My Schools", to: "/franchise/schools", icon: GraduationCap },
      { label: "Team", to: "/franchise/team", icon: Users },
      { label: "Reports", to: "/franchise/reports", icon: PieChart },
      { label: "Support", to: "/support", icon: LifeBuoy },
      { label: "Settings", to: "/franchise/settings", icon: Settings },
    ],
  },
];

const masterNav: NavGroup[] = [
  { group: "Master Franchise", items: [
    { label: "Overview", to: "/master/dashboard", icon: LayoutDashboard },
    { label: "Franchises", to: "/master/franchises", icon: Network },
    { label: "Schools", to: "/master/schools", icon: GraduationCap },
    { label: "Team", to: "/master/team", icon: Users },
  ] },
];

const teacherNav: NavGroup[] = [
  {
    group: "Classroom",
    items: [
      { label: "Today", to: "/teacher", icon: LayoutDashboard },
      { label: "My Classrooms", to: "/teacher/classes", icon: Users },
      { label: "Attendance & Pickup", to: "/teacher/attendance", icon: ClipboardCheck },
      { label: "Daily Activities", to: "/teacher/activities", icon: Palette },
      { label: "Daily Care Log", to: "/teacher/care", icon: HeartHandshake },
      { label: "Child Development", to: "/teacher/development", icon: Sparkles },
      { label: "Parent Updates", to: "/teacher/updates", icon: MessageSquare },
      { label: "Notices", to: "/teacher/notices", icon: Megaphone },
    ],
  },
  {
    group: "More",
    items: [
      { label: "Leaves", to: "/leaves", icon: CalendarOff },
      { label: "Support", to: "/support", icon: LifeBuoy },
      { label: "Settings", to: "/settings", icon: Settings },
    ],
  },
];

const parentNav: NavGroup[] = [
  {
    group: "Parent Portal",
    items: [
      { label: "Home", to: "/parent", icon: LayoutDashboard },
      { label: "My Children", to: "/parent/children", icon: Baby },
      { label: "Attendance & Pickup", to: "/parent/attendance", icon: ClipboardCheck },
      { label: "Daily Reports", to: "/parent/reports", icon: BookOpen },
      { label: "Learning & Development", to: "/parent/development", icon: Sparkles },
      { label: "Messages", to: "/parent/messages", icon: MessageSquare },
      { label: "Notices & Calendar", to: "/parent/notices", icon: Calendar },
      { label: "Documents & Consents", to: "/parent/documents", icon: ClipboardList },
      { label: "Fees & Invoices", to: "/parent/fees", icon: IndianRupee },
      { label: "Notifications", to: "/parent/notifications", icon: Bell },
    ],
  },
  {
    group: "Account",
    items: [
      { label: "Support", to: "/support", icon: LifeBuoy },
      { label: "Settings", to: "/settings", icon: Settings },
    ],
  },
];

const studentNav: NavGroup[] = [
  {
    group: "Preschool Learning",
    items: [
      { label: "Home", to: "/student", icon: Sparkles },
      { label: "My Activities", to: "/student/activities", icon: Palette },
      { label: "My Progress", to: "/student/progress", icon: GraduationCap },
    ],
  },
  {
    group: "Account",
    items: [
      { label: "Settings", to: "/settings", icon: Settings },
    ],
  },
];

const mobileNav = [
  { label: "Overview", to: "/principal", icon: LayoutDashboard },
  { label: "Students", to: "/students", icon: GraduationCap },
  { label: "Attendance", to: "/attendance", icon: ClipboardCheck },
  { label: "Reports", to: "/reports", icon: PieChart },
] as const;

const schoolRoutePrefixes = [
  "/principal",
  "/classes",
  "/students",
  "/activities",
  "/development",
  "/operations",
  "/staff",
  "/attendance",
  "/exams",
  "/notices",
  "/admissions",
  "/finance",
  "/parents",
  "/parent",
  "/transport",
  "/communication",
  "/leaves",
  "/reports",
  "/settings",
  "/support",
];

const sampleDataRoutes = new Set<string>();

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: (() => void) | undefined }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const previewMasterId = searchParams.get("masterFranchiseId");
  const previewFranchiseId = searchParams.get("franchiseId");
  const withPreviewQuery = (to: string) => {
    if (to.startsWith("/master/") && previewMasterId) return `${to}?masterFranchiseId=${encodeURIComponent(previewMasterId)}`;
    if (to.startsWith("/franchise/") && previewFranchiseId) return `${to}?franchiseId=${encodeURIComponent(previewFranchiseId)}`;
    return to;
  };
  const { activeRole, activeSchool, memberships, masterMemberships, activeMasterFranchiseId } = useSchoolContext();
  const isMasterRoute = pathname === "/master" || pathname.startsWith("/master/");
  const isSchoolRoute = schoolRoutePrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const hasFranchiseScope = memberships.some((membership) => membership.role === "franchise_owner" && !!membership.franchise_id);
  const masterMembership = masterMemberships.find((membership) => membership.master_franchise_id === activeMasterFranchiseId);
  const routeRole = isCentralRole(activeRole)
    ? activeRole
    : (pathname.startsWith("/franchise/") && memberships.some((membership) => membership.role === "franchise_owner" || membership.role === "master_franchise_owner"))
      ? "franchise_owner"
      : (isMasterRoute && masterMembership)
        ? "master_franchise_owner"
        : (hasFranchiseScope && isSchoolRoute && activeSchool && !activeRole)
          ? "franchise_owner"
          : activeRole;
  const sourceNav = isCentralRole(routeRole)
    ? (isSchoolRoute && activeSchool
        ? [{ group: "Central", items: [{ label: "Network Overview", to: "/dashboard", icon: LayoutDashboard }] }, ...schoolNav]
        : centralNav)
    : (isMasterRoute && masterMembership) || routeRole === "master_franchise_owner"
      ? masterNav
    : routeRole === "franchise_owner"
      ? (isSchoolRoute && activeSchool && !pathname.startsWith("/franchise/")
          ? [{ group: "Franchise", items: [{ label: "Back to franchise", to: "/franchise/dashboard", icon: Network }] }, ...schoolNav]
          : franchiseNav)
      : routeRole === "teacher"
        ? teacherNav
      : routeRole === "parent"
        ? parentNav
      : routeRole === "student"
        ? studentNav
      : nav;
  const groups = sourceNav
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => {
        if (!i.to) return true;
        if (i.to === "/teacher") return routeRole === "teacher" || canOpen(routeRole, "/principal");
        return canOpen(routeRole, i.to, masterMembership);
      }),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
      {groups.map((group) => (
        <div key={group.group}>
          {!collapsed && (
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/45">
              {group.group}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = item.to === pathname || pathname.startsWith(`${item.to}/`);
              const base = cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                collapsed && "justify-center px-2",
              );
              if (!item.to) {
                return (
                  <li key={item.label}>
                    <span
                      className={cn(base, "cursor-default text-sidebar-foreground/40")}
                      title={`${item.label} — available in the next release`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && (
                        <span className="flex w-full items-center justify-between">
                          {item.label}
                          <span className="rounded border border-sidebar-border px-1 text-[9px] uppercase tracking-wider">
                            Soon
                          </span>
                        </span>
                      )}
                    </span>
                  </li>
                );
              }
              return (
                <li key={item.label}>
                  <Link
                    href={withPreviewQuery(item.to)}
                    {...(onNavigate ? { onClick: onNavigate } : {})}
                    className={cn(
                      base,
                      active
                        ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-[inset_2px_0_0_0_var(--sidebar-primary)]"
                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SidebarInner({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: (() => void) | undefined;
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-4">
        {collapsed ? (
          <BrandLockup invert className="[&>div]:hidden" />
        ) : (
          <BrandLockup invert />
        )}
        {onToggle && (
          <button
            onClick={onToggle}
            className="hidden rounded-md p-1 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground lg:block"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </button>
        )}
      </div>

      <Suspense fallback={<div className="flex-1" />}>
        <NavList collapsed={collapsed} onNavigate={onNavigate} />
      </Suspense>

      <div className="border-t border-sidebar-border p-3">
        <SidebarCentreCard collapsed={collapsed} />
      </div>
    </div>
  );
}

function SidebarCentreCard({ collapsed }: { collapsed: boolean }) {
  const { activeSchool, activeMasterFranchise, activeFranchise } = useSchoolContext();
  const pathname = usePathname();
  const isFranchiseWorkspace = pathname.startsWith("/franchise/");
  const isMasterWorkspace = pathname.startsWith("/master/");
  const code = isMasterWorkspace ? "MASTER NETWORK" : isFranchiseWorkspace ? (activeFranchise?.code ?? "FRANCHISE") : activeSchool?.code ?? "CENTRAL";
  const name = isMasterWorkspace ? activeMasterFranchise?.name ?? "Master franchise" : isFranchiseWorkspace ? (activeFranchise?.name ?? "Franchise") : activeSchool?.name ?? "Central workspace";
  const city = isMasterWorkspace ? "" : isFranchiseWorkspace ? (activeFranchise?.city ?? "") : activeSchool?.city ?? "";
  return (
    <div
      className={cn(
        "rounded-lg bg-sidebar-accent/50 p-3",
        collapsed && "flex justify-center p-2",
      )}
    >
      {collapsed ? (
        <UserCircle2 className="h-5 w-5 text-sidebar-foreground/70" />
      ) : (
        <>
          <p className="text-[10px] uppercase tracking-[0.14em] text-sidebar-foreground/50">
            {code}
          </p>
          <p className="mt-1 text-xs font-medium text-sidebar-foreground">{name}</p>
          <p className="mt-0.5 text-[11px] text-sidebar-foreground/55">{city}</p>
        </>
      )}
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  live?: boolean;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();
  const { user, profile, ready: profileReady, error: profileError } = useWorkspace();
  const { ready: schoolReady, error: schoolError, activeRole, activeSchool, memberships, schools, workspaceSchools, setActiveSchool, activeMembership, setActiveMembership, masterMemberships, masterFranchises, activeMasterFranchise, activeMasterFranchiseId, setActiveMasterFranchise, myFranchises, activeFranchise, activeFranchiseId, setActiveFranchise } = useSchoolContext();
  const { isWritable, writableLoading } = useSchoolWritable(activeSchool?.id);
  const pathname = usePathname();
  const isFranchiseRoute = pathname.startsWith("/franchise/");
  const isFranchiseDashboard = pathname === "/franchise/dashboard";
  const isMasterRoute = pathname === "/master" || pathname.startsWith("/master/");
  const isSchoolRoute = schoolRoutePrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const hasFranchiseScope = memberships.some((membership) => membership.role === "franchise_owner" && !!membership.franchise_id);
  const centralMembership = memberships.find((membership) => isCentralRole(membership.role));
  const routeMasterMembership = masterMemberships.find((membership) => membership.master_franchise_id === activeMasterFranchiseId);
  const isLeadershipUser = !!activeRole && LEADERSHIP.includes(activeRole);
  const schoolReadOnly = !!activeSchool && !isCentralRole(activeRole) && (
    ["inactive", "suspended", "disabled", "archived"].includes(activeSchool.status.toLowerCase()) ||
    (!writableLoading && !isWritable)
  );
  useEffect(() => {
    if (profileReady && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [profileReady, user, pathname, router]);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) { toast.error(`Unable to sign out: ${error.message}`); return; }
    router.replace("/login");
  };

  if (!profileReady || !schoolReady) {
    return <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Restoring your secure session…</div>;
  }
  if (!user) {
    return <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Redirecting to sign in…</div>;
  }
  if (profileError || !profile) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">Account or profile unavailable</h1><p className="text-sm text-muted-foreground">Check your connection, then refresh or sign out and sign in again. If the issue continues, ask your school administrator to confirm that your account has a profile with a display name.</p><p className="break-words text-xs text-destructive">{profileError}</p><Button onClick={() => window.location.reload()}>Retry</Button><Button variant="outline" onClick={handleLogout}>Sign out</Button></div></div>;
  }
  if (schoolError) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">Workspace access could not be loaded</h1><p className="text-sm text-muted-foreground">Check your connection and retry. If this continues, contact your school administrator.</p><p className="break-words text-xs text-destructive">{schoolError}</p><Button onClick={() => window.location.reload()}>Retry</Button><Button variant="outline" onClick={handleLogout}>Sign out</Button></div></div>;
  }
  if (memberships.length === 0) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">No workspace access</h1><p className="text-sm text-muted-foreground">Your account has no active school membership. Ask your school administrator to invite or assign this account, then sign in again.</p><Button onClick={handleLogout}>Sign out</Button></div></div>;
  }
  if (memberships.length > 1 && !activeMembership && !(hasFranchiseScope && activeSchool) && !isFranchiseRoute && !(isMasterRoute && (routeMasterMembership || centralMembership))) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel w-full max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">Choose your workspace</h1><p className="text-sm text-muted-foreground">This account has access to more than one workspace. Select the one you want to open.</p>{memberships.map((membership) => { const school = schools.find((item) => item.id === membership.school_id); return <Button key={membership.id} variant="outline" className="w-full justify-between" onClick={() => setActiveMembership(membership.id)}>{school?.name ?? "Network workspace"}<span className="text-muted-foreground">{membershipRoleLabel(membership) ?? ROLE_LABELS[membership.role]}</span></Button>; })}</div></div>;
  }
  if (!isFranchiseRoute && !isLeadershipUser && activeSchool && ["inactive", "suspended", "disabled", "archived"].includes(activeSchool.status.toLowerCase())) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">Workspace is inactive</h1><p className="text-sm text-muted-foreground">This school workspace is currently inactive. Contact your school administrator for access.</p><Button onClick={handleLogout}>Sign out</Button></div></div>;
  }
  const routeRole = isMasterRoute && centralMembership
    ? centralMembership.role
    : isMasterRoute && routeMasterMembership
      ? "master_franchise_owner"
      : isFranchiseRoute && memberships.some((membership) => membership.role === "franchise_owner" || membership.role === "master_franchise_owner" || isCentralRole(membership.role))
    ? (memberships.find((m) => isCentralRole(m.role))?.role ?? "franchise_owner")
    : hasFranchiseScope && isSchoolRoute && activeSchool && !activeRole
      ? "franchise_owner"
      : activeRole;
  const routeMembership = isMasterRoute && centralMembership ? centralMembership : isMasterRoute ? routeMasterMembership : activeMembership;
  const allowed = canOpen(routeRole, pathname, routeMembership);
  if (!allowed) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-md space-y-3 p-7 text-center"><ShieldAlert className="mx-auto h-6 w-6 text-destructive" /><h1 className="font-display text-xl font-semibold">This section isn’t part of your role</h1><p className="text-sm text-muted-foreground">Signed in as {membershipRoleLabel(activeMembership) ?? (activeRole ? ROLE_LABELS[activeRole] : "member")}. Ask your school administrator if you need access.</p><Button onClick={() => router.replace(homeFor(activeRole, activeMembership))}>Go to my home</Button></div></div>;
  }
  if (sampleDataRoutes.has(pathname) && !DEMO_MODE) {
    return <div className="flex min-h-screen items-center justify-center bg-background px-5"><div className="surface-panel max-w-lg space-y-3 p-7"><h1 className="font-display text-xl font-semibold">This module is not connected to live data</h1><p className="text-sm text-muted-foreground">Its current records are prototype fixtures and are hidden for your school account. Ask your administrator when live module data is available.</p><Button onClick={() => router.replace("/dashboard")}>Return to dashboard</Button></div></div>;
  }
  const mobileItems = isCentralRole(routeRole)
    ? centralNav[0]!.items.slice(0, 4).filter((i): i is NavLeaf & { to: string } => !!i.to)
      : isMasterRoute && (routeMasterMembership || centralMembership)
      ? [{ label: "Overview", to: "/master/dashboard", icon: LayoutDashboard }, { label: "Franchises", to: "/master/franchises", icon: Network }, { label: "Schools", to: "/master/schools", icon: GraduationCap }, { label: "Team", to: "/master/team", icon: Users }]
      : routeRole === "franchise_owner"
      ? [{ label: "Overview", to: "/franchise/dashboard", icon: LayoutDashboard }, { label: "Schools", to: "/franchise/schools", icon: GraduationCap }, { label: "Team", to: "/franchise/team", icon: Users }, { label: "Reports", to: "/franchise/reports", icon: PieChart }]
      : routeRole === "student"
        ? [{ label: "My school", to: "/student", icon: GraduationCap }, ...mobileNav.filter((i) => canOpen(routeRole, i.to))]
        : mobileNav.filter((i) => canOpen(routeRole, i.to));
  const displayName = profile.full_name;
  const displayEmail = user.email ?? "";
  const displayRole = (isMasterRoute && routeMasterMembership ? membershipRoleLabel(routeMasterMembership) : membershipRoleLabel(activeMembership))
    ?? (activeRole
    ? (membershipRoleLabel(activeMembership) ?? ROLE_LABELS[activeRole])
    : memberships.some((membership) => membership.role === "franchise_owner")
      ? ROLE_LABELS.franchise_owner
      : "Central account");
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "U";

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside
        className={cn(
          "print:hidden sticky top-0 hidden h-screen shrink-0 border-r border-sidebar-border transition-[width] duration-200 lg:block",
          collapsed ? "w-[76px]" : "w-[264px]",
        )}
      >
        <SidebarInner collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] border-sidebar-border p-0">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SidebarInner collapsed={false} onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>

            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-base font-semibold sm:text-lg">{title}</h1>
              {subtitle && (
                <p className="truncate text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
              )}
            </div>

            {pathname.startsWith("/admin/master-franchises/") && <Button asChild size="sm" variant="outline"><Link href={`/master/dashboard?masterFranchiseId=${pathname.split("/").filter(Boolean).pop()}`}>View as master</Link></Button>}
            {actions}

            {isMasterRoute && masterMemberships.length > 1 && <select aria-label="Master franchise" className="h-9 max-w-40 rounded-md border border-input bg-background px-2 text-xs sm:max-w-56 sm:text-sm" value={activeMasterFranchiseId ?? ""} onChange={(event) => { setActiveMasterFranchise(event.target.value); router.replace(`/master/dashboard?masterFranchiseId=${event.target.value}`); }}><option value="" disabled>Select network</option>{masterFranchises.map((master) => <option key={master.id} value={master.id}>{master.name}</option>)}</select>}
            {isFranchiseRoute && myFranchises.length > 1 && <select aria-label="Franchise" className="h-9 max-w-40 rounded-md border border-input bg-background px-2 text-xs sm:max-w-56 sm:text-sm" value={activeFranchiseId ?? ""} onChange={(event) => { setActiveFranchise(event.target.value); router.replace("/franchise/dashboard"); }}><option value="" disabled>Select franchise</option>{myFranchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}
            {!isMasterRoute && !isFranchiseRoute && (workspaceSchools.length > 1 || (hasFranchiseScope && workspaceSchools.length > 0)) && <select aria-label="School workspace" className="h-9 max-w-40 rounded-md border border-input bg-background px-2 text-xs sm:max-w-56 sm:text-sm" value={activeSchool?.id ?? ""} onChange={(event) => setActiveSchool(event.target.value)}><option value="">Select school</option>{workspaceSchools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select>}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
                  <Bell className="h-5 w-5" />
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-semibold text-secondary-foreground">
                    0
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel>Notifications</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <p className="px-2 py-3 text-sm text-muted-foreground">No notifications.</p>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-lg border border-border px-2 py-1.5 transition-colors hover:bg-secondary">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                    {initials}
                  </span>
                  <span className="hidden text-left leading-tight sm:block">
                    <span className="block text-xs font-medium">{displayName}</span>
                    <span className="block text-[10px] text-muted-foreground">
                      {displayRole}
                    </span>
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="space-y-0.5">
                  <p className="text-sm">{displayName}</p>
                  <p className="text-xs font-normal text-muted-foreground">{displayEmail}</p>
                  <p className="text-xs font-normal text-muted-foreground">{displayRole}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem>Profile</DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings">My Centre</Link>
                </DropdownMenuItem>
                <DropdownMenuItem>Security</DropdownMenuItem>
                <DropdownMenuItem>Settings</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void handleLogout(); }} className="flex items-center gap-2 text-destructive">
                  <LogOut className="h-4 w-4" /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:pb-10">
          {schoolReadOnly && isSchoolRoute && !isFranchiseRoute && <div className="mb-5"><ReadOnlyBanner visible /></div>}
          {DEMO_MODE && sampleDataRoutes.has(pathname) && <div role="status" className="mb-5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium">Demo mode: the records on this page are illustrative sample data, not your school’s live records.</div>}
          {allowed ? (
            children
          ) : (
            <div className="surface-panel mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
              <ShieldAlert className="h-6 w-6 text-destructive" />
              <p className="mt-3 font-display font-semibold">This section isn&apos;t part of your role</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Signed in as {membershipRoleLabel(activeMembership) ?? (activeRole ? ROLE_LABELS[activeRole] : "member")}. Ask your principal if you need access.
              </p>
              <Button className="mt-5" asChild>
                <Link href={homeFor(activeRole, activeMembership)}>Go to my home</Link>
              </Button>
            </div>
          )}
        </main>
      </div>

      <nav className="print:hidden fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-card/95 backdrop-blur lg:hidden">
        {(isCentralRole(routeRole)
          ? mobileItems
          : routeRole === "teacher"
          ? [{ label: "Today", to: "/teacher" as const, icon: LayoutDashboard }, { label: "Classrooms", to: "/teacher/classes" as const, icon: Users }, { label: "Attendance", to: "/teacher/attendance" as const, icon: ClipboardCheck }, { label: "Activities", to: "/teacher/activities" as const, icon: Palette }]
          : routeRole === "parent"
          ? [{ label: "Home", to: "/parent" as const, icon: LayoutDashboard }, { label: "Reports", to: "/parent/reports" as const, icon: BookOpen }, { label: "Messages", to: "/parent/messages" as const, icon: MessageSquare }, { label: "Notices", to: "/parent/notices" as const, icon: Calendar }]
          : routeRole === "student"
          ? [{ label: "Home", to: "/student" as const, icon: Sparkles }, { label: "Activities", to: "/student/activities" as const, icon: Palette }, { label: "Progress", to: "/student/progress" as const, icon: GraduationCap }]
          : mobileItems
        ).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.to}
              className={
                "flex flex-1 flex-col items-center gap-1 py-2 text-[11px] text-muted-foreground" +
                (pathname === item.to ? " text-primary font-medium" : "")
              }
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function DemoBadge() {
  return (
    <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
      Demo data
    </span>
  );
}
