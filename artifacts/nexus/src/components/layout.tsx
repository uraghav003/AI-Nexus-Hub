import React from 'react';
import { Link, useLocation } from 'wouter';
import { 
  Activity, 
  Inbox, 
  MessageCircle, 
  Phone, 
  Calendar, 
  CheckSquare, 
  Zap, 
  Network, 
  ShieldAlert, 
  ListOrdered,
  LogOut,
  Power
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useDashboardSummary, useLogout, useSetGlobalPause, useGetPolicy } from '@workspace/api-client-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { queryClient } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';

interface NavItem {
  icon: React.ElementType;
  label: string;
  href: string;
  badgeKey?: keyof NonNullable<ReturnType<typeof useDashboardSummary>['data']>;
}

const navItems: NavItem[] = [
  { icon: Activity, label: 'COMMAND CENTER', href: '/' },
  { icon: Inbox, label: 'INBOX', href: '/inbox', badgeKey: 'unreadEmails' },
  { icon: MessageCircle, label: 'WHATSAPP', href: '/whatsapp', badgeKey: 'openWhatsApp' },
  { icon: Phone, label: 'CALLS', href: '/calls', badgeKey: 'activeCalls' },
  { icon: Calendar, label: 'MEETINGS', href: '/meetings', badgeKey: 'upcomingMeetings' },
  { icon: CheckSquare, label: 'PROJECTS', href: '/projects', badgeKey: 'openIssues' },
  { icon: Zap, label: 'AUTOMATIONS', href: '/automations', badgeKey: 'activeAutomations' },
  { icon: Network, label: 'CONNECTIONS', href: '/connections' },
  { icon: ShieldAlert, label: 'POLICIES', href: '/policies' },
  { icon: ListOrdered, label: 'EXECUTIONS', href: '/executions', badgeKey: 'activeExecutions' },
  { icon: Activity, label: 'AUDIT', href: '/audit' },
];

export function Sidebar() {
  const [location] = useLocation();
  const { user } = useAuth();
  const { data: summary } = useDashboardSummary({ query: { refetchInterval: 10000 } });
  
  const logout = useLogout();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        window.location.href = '/login';
      }
    });
  };

  return (
    <aside className="w-64 border-r border-border bg-card/50 backdrop-blur flex flex-col font-mono text-sm relative z-20">
      <div className="p-4 border-b border-border flex items-center gap-3">
        <div className="w-8 h-8 rounded border border-primary flex items-center justify-center bg-primary/10 shadow-[0_0_10px_rgba(0,212,255,0.2)]">
          <Activity className="w-5 h-5 text-primary" />
        </div>
        <div>
          <div className="font-bold text-primary tracking-widest">NEXUS</div>
          <div className="text-[10px] text-muted-foreground flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
            SYSTEM ONLINE
          </div>
        </div>
      </div>

      {user?.sandboxMode && (
        <div className="bg-warning/10 border-b border-warning/20 p-2 text-center text-warning text-xs font-bold tracking-widest flex items-center justify-center gap-2">
          <ShieldAlert className="w-3 h-3" />
          SANDBOX ACTIVE
        </div>
      )}

      <div className="flex-1 overflow-y-auto py-4 px-2 space-y-1">
        {navItems.map((item) => {
          const isActive = location === item.href || (item.href !== '/' && location.startsWith(item.href));
          const badgeCount = item.badgeKey && summary ? summary[item.badgeKey as keyof typeof summary] : 0;
          
          return (
            <Link key={item.href} href={item.href}>
              <a className={cn(
                "flex items-center justify-between px-3 py-2 rounded transition-all duration-200 group relative",
                isActive 
                  ? "bg-primary/10 text-primary" 
                  : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              )}>
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-1/2 bg-primary rounded-r shadow-[0_0_5px_rgba(0,212,255,0.5)]" />
                )}
                <div className="flex items-center gap-3">
                  <item.icon className={cn("w-4 h-4", isActive ? "text-primary drop-shadow-[0_0_3px_rgba(0,212,255,0.5)]" : "opacity-70 group-hover:opacity-100")} />
                  <span className="tracking-wider">{item.label}</span>
                </div>
                {(typeof badgeCount === 'number' && badgeCount > 0) && (
                  <Badge variant={isActive ? "default" : "secondary"} className="text-[10px] px-1.5 min-w-[20px] justify-center">
                    {badgeCount}
                  </Badge>
                )}
              </a>
            </Link>
          );
        })}
      </div>

      <div className="p-4 border-t border-border mt-auto">
        <div className="mb-4 text-xs text-muted-foreground">
          <div className="truncate mb-1">{user?.email}</div>
          <div className="flex items-center justify-between">
            <span>ID: {user?.id.substring(0, 8)}</span>
          </div>
        </div>
        <Button variant="outline" size="sm" className="w-full justify-start text-muted-foreground border-border hover:text-destructive hover:border-destructive hover:bg-destructive/10" onClick={handleLogout}>
          <LogOut className="w-4 h-4 mr-2" />
          DISCONNECT
        </Button>
      </div>
    </aside>
  );
}

export function Header() {
  const { data: policy } = useGetPolicy();
  const setPause = useSetGlobalPause();
  const { toast } = useToast();

  const isPaused = policy?.globalPaused;

  const togglePause = () => {
    setPause.mutate(
      { data: { paused: !isPaused, reason: isPaused ? undefined : "Manual override via Header" } },
      {
        onSuccess: (data) => {
          queryClient.setQueryData(['/api/policy'], data);
          toast({
            title: !isPaused ? "SYSTEM PAUSED" : "SYSTEM RESUMED",
            description: !isPaused ? "All AI operations have been halted." : "AI operations have resumed.",
            variant: !isPaused ? "warning" : "default",
          });
        }
      }
    );
  };

  return (
    <header className="h-16 border-b border-border bg-card/50 backdrop-blur flex items-center justify-between px-6 z-10 relative">
      <div className="flex items-center gap-4">
        <h2 className="font-mono text-lg font-semibold tracking-widest text-primary/80">
          SECURE TERMINAL
        </h2>
      </div>

      <div className="flex items-center gap-4">
        <Button 
          variant={isPaused ? "destructive" : "warning"}
          className={cn(
            "font-mono tracking-widest shadow-none gap-2", 
            isPaused && "animate-pulse shadow-[0_0_15px_rgba(244,63,94,0.5)]"
          )}
          onClick={togglePause}
          disabled={setPause.isPending}
        >
          <Power className="w-4 h-4" />
          {isPaused ? "RESUME SYSTEM" : "GLOBAL PAUSE"}
        </Button>
      </div>
    </header>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen bg-background overflow-hidden selection:bg-primary/30 selection:text-primary-foreground">
      <Sidebar />
      <div className="flex flex-col flex-1 relative">
        <Header />
        <main className="flex-1 overflow-auto p-6 relative">
          {/* Subtle grid background */}
          <div className="absolute inset-0 pointer-events-none opacity-5 bg-[linear-gradient(to_right,#00d4ff_1px,transparent_1px),linear-gradient(to_bottom,#00d4ff_1px,transparent_1px)] bg-[size:40px_40px]" />
          <div className="relative z-10 h-full max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
