import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useGetExecution, useCancelExecution, useRetryExecution } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Clock, Play, CheckCircle2, AlertTriangle, XCircle, Terminal, RefreshCw, X, FileJson } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { Link, useParams } from 'wouter';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function ExecutionDetail() {
  const params = useParams();
  const id = params.id as string;
  const { data: exe, isLoading } = useGetExecution(id, { query: { refetchInterval: 5000 } });
  const cancelMutation = useCancelExecution();
  const retryMutation = useRetryExecution();
  const { toast } = useToast();

  if (isLoading || !exe) return (
    <ProtectedRoute>
      <Layout>
        <div className="flex-1 flex items-center justify-center font-mono text-primary animate-pulse min-h-[50vh]">
          RETRIEVING EXECUTION DATA...
        </div>
      </Layout>
    </ProtectedRoute>
  );

  const isRunning = exe.status === 'queued' || exe.status === 'running';
  const canRetry = exe.status === 'failed' || exe.status === 'partial_failure';

  const handleCancel = () => {
    cancelMutation.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "ABORT SIGNAL SENT", description: "Execution cancellation requested.", variant: "warning" });
        queryClient.invalidateQueries({ queryKey: ['/api/executions', id] });
      }
    });
  };

  const handleRetry = () => {
    retryMutation.mutate({ id }, {
      onSuccess: () => {
        toast({ title: "RETRY INITIATED", description: "Execution added back to queue.", variant: "default" });
        queryClient.invalidateQueries({ queryKey: ['/api/executions', id] });
      }
    });
  };

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'running': return 'text-primary';
      case 'completed': return 'text-success';
      case 'failed': return 'text-destructive';
      case 'skipped': return 'text-muted-foreground';
      default: return 'text-secondary';
    }
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="space-y-6 pb-12">
          <div className="flex items-center gap-4 mb-2">
            <Link href="/executions">
              <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-primary">
                <ArrowLeft className="w-5 h-5" />
              </Button>
            </Link>
            <div className="font-mono text-sm text-muted-foreground">ID: {exe.id}</div>
            <Badge variant={
              exe.status === 'completed' ? 'success' : 
              exe.status === 'failed' ? 'destructive' : 
              exe.status === 'running' ? 'primary' : 'outline'
            } className="font-mono uppercase tracking-widest text-[10px]">
              {exe.status.replace('_', ' ')}
            </Badge>
          </div>

          <Card className="border-border/50 bg-card/80">
            <CardContent className="p-6">
              <h2 className="text-xl font-bold text-foreground mb-4">{exe.instruction}</h2>
              <div className="flex gap-6 text-sm font-mono text-muted-foreground">
                <div className="flex items-center gap-2"><Clock className="w-4 h-4" /> {formatDate(exe.createdAt)}</div>
                {exe.latencyMs && <div>LATENCY: {exe.latencyMs}ms</div>}
                {exe.tokenUsage && <div>USAGE: {exe.tokenUsage} tkns</div>}
              </div>
            </CardContent>
            <div className="p-4 border-t border-border/50 bg-background/50 flex justify-end gap-3">
              {isRunning && (
                <Button variant="destructive" className="font-mono gap-2 text-xs" onClick={handleCancel} disabled={cancelMutation.isPending}>
                  <X className="w-4 h-4" /> ABORT EXECUTION
                </Button>
              )}
              {canRetry && (
                <Button variant="outline" className="font-mono gap-2 text-xs border-primary text-primary hover:bg-primary/10" onClick={handleRetry} disabled={retryMutation.isPending}>
                  <RefreshCw className="w-4 h-4" /> RETRY FAILED
                </Button>
              )}
            </div>
          </Card>

          {exe.plan && (
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader className="py-3 px-4 border-b border-primary/20">
                <CardTitle className="font-mono text-sm flex items-center gap-2 text-primary">
                  <FileJson className="w-4 h-4" /> EXECUTION PLAN
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <pre className="font-mono text-xs text-foreground/80 whitespace-pre-wrap">{exe.plan}</pre>
              </CardContent>
            </Card>
          )}

          <div className="space-y-4">
            <h3 className="font-mono font-bold text-lg text-primary flex items-center gap-2">
              <Terminal className="w-5 h-5" /> ACTION TRACE
            </h3>
            
            <div className="space-y-3">
              {exe.actions?.map((action, idx) => (
                <Card key={action.id} className={cn("border-border/50 transition-colors", action.status === 'running' ? "border-primary shadow-[0_0_15px_rgba(0,212,255,0.1)]" : "")}>
                  <div className="p-4 flex items-start gap-4">
                    <div className="mt-1 font-mono text-lg font-bold text-muted-foreground/50 w-6 text-center">
                      {idx + 1}
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between items-start mb-2">
                        <div className="font-mono text-sm font-bold">{action.type}</div>
                        <div className={cn("font-mono text-[10px] uppercase font-bold", getStatusColor(action.status))}>
                          {action.status}
                        </div>
                      </div>
                      <div className="text-sm text-foreground/80 mb-2">{action.description}</div>
                      {action.error && (
                        <div className="mt-2 p-3 bg-destructive/10 border border-destructive/20 text-destructive text-xs font-mono rounded">
                          {action.error}
                        </div>
                      )}
                      <div className="flex gap-4 mt-3 text-[10px] font-mono text-muted-foreground">
                        {action.providerRef && <div>REF: {action.providerRef}</div>}
                        {action.attemptCount > 1 && <div>ATTEMPTS: {action.attemptCount}</div>}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
              {(!exe.actions || exe.actions.length === 0) && (
                <div className="text-center p-8 border border-dashed border-border/50 rounded-lg text-muted-foreground font-mono text-xs">
                  AWAITING PLAN GENERATION...
                </div>
              )}
            </div>
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
