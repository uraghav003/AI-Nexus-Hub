import React from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListConnections, useTestConnection, Connection } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Network, CheckCircle2, AlertTriangle, Link as LinkIcon, RefreshCw, XCircle } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

// Using si icons for brands (only icons confirmed in this version of react-icons)
import { SiGmail, SiWhatsapp, SiNotion, SiLinear } from 'react-icons/si';
import { Mail, Phone, Video } from 'lucide-react';

const providerIcons: Record<string, React.ElementType> = {
  gmail: SiGmail,
  outlook: Mail,
  whatsapp: SiWhatsapp,
  twilio: Phone,
  teams: Video,
  notion: SiNotion,
  linear: SiLinear,
};

export default function Connections() {
  const { data: connections } = useListConnections({ query: { refetchInterval: 30000 } });

  return (
    <ProtectedRoute>
      <Layout>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-mono font-bold text-primary flex items-center gap-3">
                <Network className="w-6 h-6" />
                INTEGRATION MATRIX
              </h1>
              <p className="text-muted-foreground font-mono mt-2">Manage external provider links and sandbox status.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {connections?.map(conn => (
              <ConnectionCard key={conn.provider} connection={conn} />
            ))}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function ConnectionCard({ connection }: { connection: Connection }) {
  const testMutation = useTestConnection();
  const { toast } = useToast();
  const Icon = providerIcons[connection.provider] || LinkIcon;

  const handleTest = () => {
    testMutation.mutate({ provider: connection.provider }, {
      onSuccess: (result) => {
        toast({
          title: result.success ? "LINK VERIFIED" : "LINK FAILED",
          description: result.result,
          variant: result.success ? "success" : "destructive",
        });
      }
    });
  };

  const getStatusDisplay = () => {
    switch(connection.status) {
      case 'connected': return { color: 'text-success', bg: 'bg-success/10', border: 'border-success/30', icon: CheckCircle2, text: 'ONLINE' };
      case 'sandbox': return { color: 'text-warning', bg: 'bg-warning/10', border: 'border-warning/30', icon: AlertTriangle, text: 'SANDBOX' };
      case 'error': return { color: 'text-destructive', bg: 'bg-destructive/10', border: 'border-destructive/30', icon: XCircle, text: 'ERROR' };
      default: return { color: 'text-muted-foreground', bg: 'bg-muted/10', border: 'border-border/50', icon: LinkIcon, text: 'OFFLINE' };
    }
  };

  const status = getStatusDisplay();

  return (
    <Card className={cn("border-border/50 relative overflow-hidden", connection.status === 'connected' ? "border-success/30" : "")}>
      <CardHeader className="pb-3 border-b border-border/30 bg-card/50">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className={cn("w-10 h-10 rounded flex items-center justify-center border", status.bg, status.border, status.color)}>
              <Icon className="w-5 h-5" />
            </div>
            <CardTitle className="text-lg">{connection.displayName}</CardTitle>
          </div>
          <Badge variant="outline" className={cn("font-mono text-[10px] tracking-widest gap-1 border", status.border, status.color)}>
            <status.icon className="w-3 h-3" />
            {status.text}
          </Badge>
        </div>
      </CardHeader>
      
      <CardContent className="py-4 space-y-4">
        <div className="text-sm font-mono space-y-2 text-muted-foreground">
          <div className="flex justify-between">
            <span>IDENTIFIER:</span>
            <span className="text-foreground">{connection.accountIdentifier || '--'}</span>
          </div>
          <div className="flex justify-between">
            <span>LAST SYNC:</span>
            <span className="text-foreground">{formatDate(connection.lastSyncAt) || 'NEVER'}</span>
          </div>
          <div className="flex justify-between">
            <span>WEBHOOK:</span>
            <span className={connection.webhookHealthy ? "text-success" : "text-destructive"}>
              {connection.webhookHealthy ? 'HEALTHY' : connection.webhookHealthy === false ? 'FAILING' : 'N/A'}
            </span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="pt-0 pb-4 px-4 flex gap-2">
        <Button 
          variant="outline" 
          className="flex-1 font-mono tracking-widest text-xs h-8"
          onClick={handleTest}
          disabled={testMutation.isPending || connection.status === 'disconnected'}
        >
          {testMutation.isPending ? <RefreshCw className="w-3 h-3 mr-2 animate-spin" /> : "TEST LINK"}
        </Button>
        <Button variant="secondary" className="flex-1 font-mono tracking-widest text-xs h-8">
          CONFIGURE
        </Button>
      </CardFooter>
    </Card>
  );
}
