import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListConversations, useGetWhatsAppSummary, useGetConversation, useSendWhatsAppMessage } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MessageCircle, Check, Send, Phone as PhoneIcon, User, Search } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';

export default function WhatsApp() {
  const { data: summary } = useGetWhatsAppSummary({ query: { refetchInterval: 30000 } });
  const { data: conversations } = useListConversations({ limit: 50 }, { query: { refetchInterval: 30000 } });
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);

  return (
    <ProtectedRoute>
      <Layout>
        <div className="flex h-[calc(100vh-8rem)] gap-6">
          {/* List View */}
          <div className="w-1/3 flex flex-col min-w-[350px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-mono font-bold text-success flex items-center gap-2">
                <MessageCircle className="w-5 h-5" />
                SECURE COMMS
              </h2>
              <div className="flex gap-2">
                {summary && summary.unread > 0 && (
                  <Badge variant="success" className="bg-success/20">{summary.unread} UNREAD</Badge>
                )}
                {summary && summary.open > 0 && (
                  <Badge variant="secondary">{summary.open} ACTIVE</Badge>
                )}
              </div>
            </div>

            <Card className="flex-1 overflow-hidden border-border/50 bg-card/50">
              <div className="p-3 border-b border-border/50">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Search contact..." className="pl-9 h-9 bg-background/50 border-border/50" />
                </div>
              </div>
              <div className="h-[calc(100%-60px)] overflow-y-auto divide-y divide-border/30">
                {conversations?.items.map(conv => (
                  <div 
                    key={conv.id} 
                    className={cn(
                      "p-4 cursor-pointer hover:bg-white/5 transition-colors border-l-2",
                      selectedConvId === conv.id ? "border-success bg-success/5" : "border-transparent",
                      conv.unreadCount > 0 ? "bg-white/5" : ""
                    )}
                    onClick={() => setSelectedConvId(conv.id)}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <User className={cn("w-4 h-4", conv.unreadCount > 0 ? "text-success" : "text-muted-foreground")} />
                        <span className={cn("text-sm font-bold truncate max-w-[150px]", conv.unreadCount > 0 ? "text-foreground" : "text-muted-foreground")}>
                          {conv.contactName}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {formatDate(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground line-clamp-1 mb-2 font-sans">{conv.lastMessage}</div>
                    <div className="flex justify-between items-center mt-2">
                      <div className="text-[10px] text-muted-foreground font-mono">{conv.contactPhone}</div>
                      <Badge variant={conv.status === 'open' ? 'success' : 'outline'} className="text-[9px] uppercase px-1 py-0 h-4">
                        {conv.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail View */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedConvId ? (
              <ConversationDetail convId={selectedConvId} />
            ) : (
              <Card className="flex-1 flex flex-col items-center justify-center border-dashed border-border/50 bg-transparent">
                <MessageCircle className="w-16 h-16 text-muted-foreground/30 mb-4" />
                <div className="text-muted-foreground font-mono">ESTABLISH CONNECTION TO PROCEED</div>
              </Card>
            )}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function ConversationDetail({ convId }: { convId: string }) {
  const { data: convDetail, isLoading } = useGetConversation(convId, { query: { enabled: !!convId } });
  const sendMutation = useSendWhatsAppMessage();
  const [message, setMessage] = useState('');
  const { toast } = useToast();

  const handleSend = () => {
    if (!message.trim()) return;
    sendMutation.mutate({ data: { type: 'text', text: message } }, {
      onSuccess: () => {
        setMessage('');
        queryClient.invalidateQueries({ queryKey: ['/api/whatsapp/conversations', convId] });
      },
      onError: () => toast({ title: "DELIVERY FAILED", description: "Message could not be routed.", variant: "destructive" })
    });
  };

  if (isLoading) return <div className="flex-1 flex items-center justify-center font-mono text-success animate-pulse">ESTABLISHING SECURE LINK...</div>;
  if (!convDetail) return null;

  return (
    <div className="flex flex-col h-full gap-4">
      <Card className="border-border/50 bg-card/80 shrink-0">
        <CardHeader className="py-3 px-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-success/20 flex items-center justify-center text-success border border-success/30">
                <User className="w-5 h-5" />
              </div>
              <div>
                <CardTitle className="text-lg">{convDetail.contactName}</CardTitle>
                <div className="text-xs text-muted-foreground font-mono">
                  {convDetail.contactPhone}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" title="Call">
                <PhoneIcon className="w-4 h-4" />
              </Button>
              <Button size="sm" variant={convDetail.status === 'open' ? 'success' : 'outline'} title="Resolve">
                <Check className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      <Card className="flex-1 overflow-hidden border-border/50 flex flex-col bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] bg-repeat">
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-background/90 backdrop-blur-sm">
          {convDetail.messages.slice().reverse().map(msg => (
            <div key={msg.id} className={cn("flex flex-col max-w-[75%]", msg.direction === 'outbound' ? "ml-auto items-end" : "mr-auto items-start")}>
              <div className={cn(
                "p-3 rounded-xl text-sm font-sans relative",
                msg.direction === 'outbound' 
                  ? "bg-success/80 text-success-foreground rounded-tr-sm" 
                  : "bg-card border border-border text-foreground rounded-tl-sm shadow-sm"
              )}>
                {msg.text}
                <div className={cn(
                  "text-[9px] mt-1 flex items-center justify-end gap-1 opacity-70",
                  msg.direction === 'outbound' ? "text-success-foreground" : "text-muted-foreground"
                )}>
                  {formatDate(msg.sentAt).split(',')[1]}
                  {msg.direction === 'outbound' && (
                    <Check className={cn("w-3 h-3", msg.deliveryStatus === 'read' ? "text-blue-300" : "")} />
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
        
        <div className="p-3 border-t border-border/50 bg-card">
          <div className="flex items-center gap-2">
            <Input 
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Type message..."
              className="flex-1 bg-background/50 border-success/30 focus-visible:ring-success font-sans rounded-full h-10 px-4"
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            />
            <Button 
              onClick={handleSend} 
              disabled={sendMutation.isPending || !message.trim()}
              className="rounded-full w-10 h-10 p-0 shrink-0 bg-success hover:bg-success/80 text-success-foreground"
            >
              <Send className="w-4 h-4 -ml-0.5 mt-0.5" />
            </Button>
          </div>
          {convDetail.suggestedReply && !message && (
            <div className="mt-2 ml-2 text-xs font-mono text-muted-foreground flex items-center gap-2 cursor-pointer hover:text-success transition-colors" onClick={() => setMessage(convDetail.suggestedReply || '')}>
              <Zap className="w-3 h-3 text-success" /> {convDetail.suggestedReply}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

// Need Zap import for the above
import { Zap } from 'lucide-react';
