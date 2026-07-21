import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListCalls, useGetCallsSummary, useGetCall, useInitiateCall } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Phone, PhoneOutgoing, PhoneIncoming, PhoneMissed, Play, FileText, Clock, User, Mic } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function Calls() {
  const { data: summary } = useGetCallsSummary({ query: { refetchInterval: 30000 } });
  const { data: calls } = useListCalls({ limit: 50 }, { query: { refetchInterval: 30000 } });
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);

  return (
    <ProtectedRoute>
      <Layout>
        <div className="flex h-[calc(100vh-8rem)] gap-6">
          {/* List View */}
          <div className="w-1/3 flex flex-col min-w-[350px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-mono font-bold text-primary flex items-center gap-2">
                <Phone className="w-5 h-5" />
                VOICE TERMINAL
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-4">
              <div className="bg-card/50 border border-border/50 rounded p-2 text-center">
                <div className="text-[10px] text-muted-foreground font-mono">TODAY</div>
                <div className="text-lg font-bold text-foreground">{summary?.totalToday || 0}</div>
              </div>
              <div className="bg-success/10 border border-success/30 rounded p-2 text-center">
                <div className="text-[10px] text-success font-mono">INBOUND</div>
                <div className="text-lg font-bold text-success">{summary?.inbound || 0}</div>
              </div>
              <div className="bg-destructive/10 border border-destructive/30 rounded p-2 text-center">
                <div className="text-[10px] text-destructive font-mono">MISSED</div>
                <div className="text-lg font-bold text-destructive">{summary?.missed || 0}</div>
              </div>
            </div>

            <Card className="flex-1 overflow-hidden border-border/50 bg-card/50">
              <div className="h-full overflow-y-auto divide-y divide-border/30">
                {calls?.items.map(call => (
                  <div 
                    key={call.id} 
                    className={cn(
                      "p-4 cursor-pointer hover:bg-white/5 transition-colors border-l-2",
                      selectedCallId === call.id ? "border-primary bg-primary/5" : "border-transparent",
                      call.status === 'missed' ? "border-l-destructive" : ""
                    )}
                    onClick={() => setSelectedCallId(call.id)}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        {call.direction === 'inbound' && call.status !== 'missed' && <PhoneIncoming className="w-4 h-4 text-success" />}
                        {call.direction === 'outbound' && <PhoneOutgoing className="w-4 h-4 text-primary" />}
                        {call.status === 'missed' && <PhoneMissed className="w-4 h-4 text-destructive" />}
                        
                        <span className="text-sm font-bold truncate max-w-[150px] text-foreground">
                          {call.contactName || (call.direction === 'inbound' ? call.fromNumber : call.toNumber)}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {formatDate(call.startedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
                        <Clock className="w-3 h-3" />
                        {call.durationSeconds ? `${Math.floor(call.durationSeconds / 60)}m ${call.durationSeconds % 60}s` : '--'}
                      </div>
                      <div className="flex gap-1">
                        {call.hasTranscript && <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 bg-background">TXT</Badge>}
                        {call.aiHandled && <Badge variant="primary" className="text-[9px] px-1 py-0 h-4 bg-primary/20 text-primary border-primary/50">AI</Badge>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail View */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedCallId ? (
              <CallDetail callId={selectedCallId} />
            ) : (
              <Card className="flex-1 flex flex-col items-center justify-center border-dashed border-border/50 bg-transparent">
                <Mic className="w-16 h-16 text-muted-foreground/30 mb-4" />
                <div className="text-muted-foreground font-mono">AWAITING AUDIO STREAM</div>
              </Card>
            )}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function CallDetail({ callId }: { callId: string }) {
  const { data: callDetail, isLoading } = useGetCall(callId, { query: { enabled: !!callId } });

  if (isLoading) return <div className="flex-1 flex items-center justify-center font-mono text-primary animate-pulse">ANALYZING AUDIO DATA...</div>;
  if (!callDetail) return null;

  return (
    <div className="flex flex-col h-full gap-4">
      <Card className="border-border/50 bg-card/80 shrink-0">
        <CardHeader className="pb-4">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-4">
              <div className={cn(
                "w-12 h-12 rounded-full flex items-center justify-center border",
                callDetail.direction === 'inbound' ? "bg-success/10 border-success/30 text-success" : "bg-primary/10 border-primary/30 text-primary"
              )}>
                {callDetail.direction === 'inbound' ? <PhoneIncoming className="w-6 h-6" /> : <PhoneOutgoing className="w-6 h-6" />}
              </div>
              <div>
                <CardTitle className="text-xl mb-1">{callDetail.contactName || "Unknown Caller"}</CardTitle>
                <div className="text-sm text-muted-foreground font-mono flex items-center gap-4">
                  <span>{callDetail.direction === 'inbound' ? callDetail.fromNumber : callDetail.toNumber}</span>
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {callDetail.durationSeconds}s</span>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline">
                <Play className="w-4 h-4 mr-2" /> PLAY REC
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="flex-1 overflow-hidden flex gap-4">
        {/* Transcript */}
        <Card className="flex-1 overflow-hidden border-border/50 flex flex-col">
          <CardHeader className="py-3 px-4 border-b border-border/50 bg-card/50">
            <div className="font-mono text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4" /> TRANSCRIPT
            </div>
          </CardHeader>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {callDetail.transcript.map((entry, i) => (
              <div key={i} className="font-sans text-sm">
                <div className="text-[10px] font-mono mb-1 uppercase tracking-widest text-muted-foreground flex items-center gap-2">
                  <span className={cn("w-2 h-2 rounded-full", entry.speaker === 'ai' ? "bg-primary" : "bg-secondary")} />
                  {entry.speaker}
                </div>
                <div className={cn("p-3 rounded-r-lg rounded-bl-lg border", entry.speaker === 'ai' ? "bg-primary/5 border-primary/20 text-primary-foreground" : "bg-card border-border text-foreground")}>
                  {entry.text}
                </div>
              </div>
            ))}
            {callDetail.transcript.length === 0 && (
              <div className="text-center text-muted-foreground font-mono text-sm mt-10">NO TRANSCRIPT AVAILABLE</div>
            )}
          </div>
        </Card>

        {/* AI Analysis */}
        <Card className="w-1/3 min-w-[250px] overflow-hidden border-border/50 flex flex-col bg-primary/5">
          <CardHeader className="py-3 px-4 border-b border-primary/20">
            <div className="font-mono text-sm font-bold text-primary flex items-center gap-2">
              <Mic className="w-4 h-4" /> AI ANALYSIS
            </div>
          </CardHeader>
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            <div>
              <div className="text-[10px] font-mono mb-2 text-primary/70 tracking-widest">SUMMARY</div>
              <p className="text-sm font-sans leading-relaxed text-foreground/90">
                {callDetail.summary || "No summary generated for this call."}
              </p>
            </div>
            
            {callDetail.actionItems && callDetail.actionItems.length > 0 && (
              <div>
                <div className="text-[10px] font-mono mb-2 text-primary/70 tracking-widest">ACTION ITEMS</div>
                <ul className="space-y-2">
                  {callDetail.actionItems.map((item, i) => (
                    <li key={i} className="text-sm font-sans flex items-start gap-2">
                      <span className="text-primary mt-1">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
