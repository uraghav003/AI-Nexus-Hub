import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListExecutions } from '@workspace/api-client-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ListOrdered, Play, CheckCircle2, AlertTriangle, XCircle, Clock, ChevronRight } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { Link } from 'wouter';

export default function Executions() {
  const { data: executions } = useListExecutions({ limit: 50 }, { query: { refetchInterval: 10000 } });

  const getStatusDisplay = (status: string) => {
    switch(status) {
      case 'queued': return { variant: 'secondary' as const, icon: Clock, label: 'QUEUED' };
      case 'running': return { variant: 'primary' as const, icon: Play, label: 'RUNNING', pulse: true };
      case 'completed': return { variant: 'success' as const, icon: CheckCircle2, label: 'COMPLETED' };
      case 'partial_failure': return { variant: 'warning' as const, icon: AlertTriangle, label: 'PARTIAL' };
      case 'failed': return { variant: 'destructive' as const, icon: XCircle, label: 'FAILED' };
      case 'cancelled': return { variant: 'outline' as const, icon: XCircle, label: 'CANCELLED' };
      default: return { variant: 'default' as const, icon: Clock, label: status };
    }
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="h-[calc(100vh-8rem)] flex flex-col">
          <div className="mb-6">
            <h1 className="text-2xl font-mono font-bold text-primary flex items-center gap-3">
              <ListOrdered className="w-6 h-6" />
              EXECUTION HISTORY
            </h1>
            <p className="text-muted-foreground font-mono mt-2 text-sm tracking-widest">ASYNC AI TASK QUEUE.</p>
          </div>

          <Card className="flex-1 overflow-hidden border-border/50 bg-card/50 flex flex-col">
            <div className="flex-1 overflow-y-auto p-0">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-[10px] font-mono tracking-widest text-muted-foreground bg-background/80 sticky top-0 backdrop-blur z-10">
                  <tr>
                    <th className="px-6 py-4 font-normal border-b border-border/50 w-48">TIMESTAMP</th>
                    <th className="px-6 py-4 font-normal border-b border-border/50">INSTRUCTION</th>
                    <th className="px-6 py-4 font-normal border-b border-border/50 w-32">CHANNEL</th>
                    <th className="px-6 py-4 font-normal border-b border-border/50 w-32">STATUS</th>
                    <th className="px-6 py-4 font-normal border-b border-border/50 w-16 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {executions?.items.map(exe => {
                    const status = getStatusDisplay(exe.status);
                    return (
                      <tr key={exe.id} className="hover:bg-white/5 transition-colors group cursor-pointer" onClick={() => window.location.href = `/executions/${exe.id}`}>
                        <td className="px-6 py-4 font-mono text-xs text-muted-foreground">
                          {formatDate(exe.createdAt)}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-medium text-foreground mb-1 line-clamp-1">{exe.instruction}</div>
                          {exe.summary && <div className="text-xs text-muted-foreground line-clamp-1">{exe.summary}</div>}
                        </td>
                        <td className="px-6 py-4">
                          {exe.channel ? (
                            <Badge variant="outline" className="text-[9px] uppercase px-1 py-0 h-4 bg-transparent border-border font-mono">
                              {exe.channel}
                            </Badge>
                          ) : <span className="text-muted-foreground text-xs">--</span>}
                        </td>
                        <td className="px-6 py-4">
                          <Badge variant={status.variant} className={cn("text-[9px] uppercase font-mono gap-1", status.pulse && "animate-pulse")}>
                            <status.icon className="w-3 h-3" /> {status.label}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground group-hover:text-primary">
                            <ChevronRight className="w-4 h-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {(!executions || executions.items.length === 0) && (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground font-mono text-xs">
                        NO EXECUTIONS IN HISTORY
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
