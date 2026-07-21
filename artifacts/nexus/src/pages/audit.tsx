import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListAuditEvents } from '@workspace/api-client-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Activity, Shield, Bot, User, Globe, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { Link } from 'wouter';

export default function Audit() {
  const { data: auditLogs } = useListAuditEvents({ limit: 100 }, { query: { refetchInterval: 10000 } });

  const getActorIcon = (actor: string) => {
    switch(actor) {
      case 'ai': return <Bot className="w-4 h-4 text-primary" />;
      case 'owner': return <User className="w-4 h-4 text-secondary" />;
      case 'system': return <Shield className="w-4 h-4 text-warning" />;
      case 'webhook': return <Globe className="w-4 h-4 text-muted-foreground" />;
      default: return <Activity className="w-4 h-4" />;
    }
  };

  const getStatusIcon = (status: string) => {
    switch(status) {
      case 'success': return <CheckCircle2 className="w-3 h-3 text-success" />;
      case 'failure': return <AlertTriangle className="w-3 h-3 text-destructive" />;
      case 'blocked': return <Shield className="w-3 h-3 text-warning" />;
      default: return null;
    }
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="h-[calc(100vh-8rem)] flex flex-col">
          <div className="mb-6 flex justify-between items-end">
            <div>
              <h1 className="text-2xl font-mono font-bold text-primary flex items-center gap-3">
                <Activity className="w-6 h-6" />
                IMMUTABLE AUDIT LOG
              </h1>
              <p className="text-muted-foreground font-mono mt-2 text-sm tracking-widest">ALL SYSTEM ACTIONS RECORDED SECURELY.</p>
            </div>
            <div className="font-mono text-xs text-muted-foreground border border-border/50 px-3 py-1 rounded bg-card/50 backdrop-blur">
              TOTAL RECORDS: {auditLogs?.total || 0}
            </div>
          </div>

          <Card className="flex-1 overflow-hidden border-border/50 bg-card/50 flex flex-col">
            <div className="flex-1 overflow-y-auto p-0">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-[10px] font-mono tracking-widest text-muted-foreground bg-background/80 sticky top-0 backdrop-blur z-10">
                  <tr>
                    <th className="px-4 py-3 font-normal border-b border-border/50 w-32">TIMESTAMP</th>
                    <th className="px-4 py-3 font-normal border-b border-border/50 w-24">ACTOR</th>
                    <th className="px-4 py-3 font-normal border-b border-border/50 w-32">CHANNEL</th>
                    <th className="px-4 py-3 font-normal border-b border-border/50">ACTION RECORD</th>
                    <th className="px-4 py-3 font-normal border-b border-border/50 w-24 text-center">STATUS</th>
                    <th className="px-4 py-3 font-normal border-b border-border/50 w-24 text-right">METRICS</th>
                  </tr>
                </thead>
                <tbody className="font-mono divide-y divide-border/30">
                  {auditLogs?.items.map(log => (
                    <tr key={log.id} className="hover:bg-white/5 transition-colors group">
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(log.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {getActorIcon(log.actor)}
                          <span className="text-[10px] uppercase">{log.actor}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[9px] uppercase px-1 py-0 h-4 bg-transparent border-border">
                          {log.channel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-sm font-semibold text-foreground mb-1">{log.action}</div>
                        <div className="text-xs text-muted-foreground line-clamp-1">{log.inputSummary || log.resultSummary}</div>
                        {log.executionId && (
                          <Link href={`/executions/${log.executionId}`}>
                            <a className="text-[10px] text-primary hover:underline mt-1 inline-block">ID: {log.executionId.substring(0, 8)}</a>
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          {getStatusIcon(log.status)}
                          <span className={cn(
                            "text-[10px] uppercase",
                            log.status === 'success' ? "text-success" : 
                            log.status === 'failure' ? "text-destructive" : "text-warning"
                          )}>{log.status}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-[10px] text-muted-foreground whitespace-nowrap">
                        {log.latencyMs && <div>{log.latencyMs}ms</div>}
                        {log.tokenUsage && <div>{log.tokenUsage} tkn</div>}
                      </td>
                    </tr>
                  ))}
                  {(!auditLogs || auditLogs.items.length === 0) && (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground font-mono text-xs">
                        NO AUDIT RECORDS FOUND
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
