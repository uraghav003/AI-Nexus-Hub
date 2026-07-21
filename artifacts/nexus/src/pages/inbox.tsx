import React, { useState } from 'react';
import { ProtectedRoute } from '@/components/protected-route';
import { Layout } from '@/components/layout';
import { useListThreads, useGetInboxSummary, useReplyToThread, useTriageThread, ThreadPriority } from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Clock, AlertCircle, Send, Archive, Check, Inbox as InboxIcon } from 'lucide-react';
import { formatDate, cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { queryClient } from '@/lib/queryClient';
import { useGetThread } from '@workspace/api-client-react';

export default function Inbox() {
  const { data: summary } = useGetInboxSummary({ query: { refetchInterval: 30000 } });
  const { data: threads } = useListThreads({ limit: 50 }, { query: { refetchInterval: 30000 } });
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'destructive';
      case 'high': return 'warning';
      case 'normal': return 'secondary';
      default: return 'outline';
    }
  };

  return (
    <ProtectedRoute>
      <Layout>
        <div className="flex h-[calc(100vh-8rem)] gap-6">
          {/* List View */}
          <div className="w-1/3 flex flex-col min-w-[350px]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-mono font-bold text-primary flex items-center gap-2">
                <InboxIcon className="w-5 h-5" />
                COMM LINK
              </h2>
              <div className="flex gap-2">
                {summary && summary.unread > 0 && (
                  <Badge variant="default">{summary.unread} UNREAD</Badge>
                )}
                {summary && summary.urgent > 0 && (
                  <Badge variant="destructive">{summary.urgent} URGENT</Badge>
                )}
              </div>
            </div>

            <Card className="flex-1 overflow-hidden border-border/50 bg-card/50">
              <div className="h-full overflow-y-auto divide-y divide-border/30">
                {threads?.items.map(thread => (
                  <div 
                    key={thread.id} 
                    className={cn(
                      "p-4 cursor-pointer hover:bg-white/5 transition-colors border-l-2",
                      selectedThreadId === thread.id ? "border-primary bg-primary/5" : "border-transparent",
                      thread.unread ? "bg-white/5" : ""
                    )}
                    onClick={() => setSelectedThreadId(thread.id)}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <Mail className={cn("w-4 h-4", thread.unread ? "text-primary" : "text-muted-foreground")} />
                        <span className={cn("text-sm font-bold truncate max-w-[150px]", thread.unread ? "text-foreground" : "text-muted-foreground")}>
                          {thread.from}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {formatDate(thread.lastMessageAt)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold mb-1 truncate">{thread.subject}</div>
                    <div className="text-xs text-muted-foreground line-clamp-2 mb-2">{thread.snippet}</div>
                    <div className="flex justify-between items-center mt-2">
                      <Badge variant={getPriorityColor(thread.priority)} className="text-[9px] uppercase px-1 py-0 h-4">
                        {thread.priority}
                      </Badge>
                      <Badge variant="outline" className="text-[9px] uppercase px-1 py-0 h-4 bg-background">
                        {thread.provider}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail View */}
          <div className="flex-1 flex flex-col min-w-0">
            {selectedThreadId ? (
              <ThreadDetail threadId={selectedThreadId} />
            ) : (
              <Card className="flex-1 flex flex-col items-center justify-center border-dashed border-border/50 bg-transparent">
                <Mail className="w-16 h-16 text-muted-foreground/30 mb-4" />
                <div className="text-muted-foreground font-mono">SELECT TRANSMISSION TO VIEW</div>
              </Card>
            )}
          </div>
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

function ThreadDetail({ threadId }: { threadId: string }) {
  const { data: threadDetail, isLoading } = useGetThread(threadId, { query: { enabled: !!threadId } });
  const replyMutation = useReplyToThread();
  const triageMutation = useTriageThread();
  const [replyBody, setReplyBody] = useState('');
  const { toast } = useToast();

  const handleReply = () => {
    if (!replyBody.trim()) return;
    replyMutation.mutate({ data: { body: replyBody } }, {
      onSuccess: () => {
        toast({ title: "TRANSMISSION SENT", description: "Reply dispatched successfully.", variant: "success" });
        setReplyBody('');
        queryClient.invalidateQueries({ queryKey: ['/api/threads', threadId] });
      },
      onError: () => toast({ title: "TRANSMISSION FAILED", description: "Could not send reply.", variant: "destructive" })
    });
  };

  const handleTriage = (archive: boolean, markRead: boolean) => {
    triageMutation.mutate({ data: { archive, markRead } }, {
      onSuccess: () => {
        toast({ title: "STATUS UPDATED", description: "Thread status modified.", variant: "default" });
        queryClient.invalidateQueries({ queryKey: ['/api/threads'] });
        queryClient.invalidateQueries({ queryKey: ['/api/inbox/summary'] });
      }
    });
  };

  if (isLoading) return <div className="flex-1 flex items-center justify-center font-mono text-primary animate-pulse">DECRYPTING TRANSMISSION...</div>;
  if (!threadDetail) return null;

  return (
    <div className="flex flex-col h-full gap-4">
      <Card className="border-border/50 bg-card/80 shrink-0">
        <CardHeader className="pb-4">
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-xl mb-2">{threadDetail.subject}</CardTitle>
              <div className="text-sm text-muted-foreground font-mono flex items-center gap-2">
                FROM: <span className="text-foreground">{threadDetail.from} &lt;{threadDetail.fromEmail}&gt;</span>
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => handleTriage(false, true)} title="Mark Read">
                <Check className="w-4 h-4" />
              </Button>
              <Button size="sm" variant="outline" onClick={() => handleTriage(true, true)} title="Archive">
                <Archive className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        {threadDetail.aiSummary && (
          <div className="px-6 pb-4">
            <div className="bg-primary/5 border border-primary/20 p-3 rounded font-mono text-sm">
              <div className="text-primary font-bold mb-1 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" /> AI SUMMARY
              </div>
              <div className="text-muted-foreground">{threadDetail.aiSummary}</div>
            </div>
          </div>
        )}
      </Card>

      <Card className="flex-1 overflow-hidden border-border/50 flex flex-col">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {threadDetail.messages.map(msg => (
            <div key={msg.id} className={cn("flex flex-col max-w-[85%]", msg.isOwn ? "ml-auto items-end" : "mr-auto items-start")}>
              <div className="text-xs text-muted-foreground font-mono mb-1">
                {msg.isOwn ? 'YOU' : msg.from} • {formatDate(msg.sentAt)}
              </div>
              <div className={cn(
                "p-4 rounded-lg text-sm",
                msg.isOwn ? "bg-primary/20 border border-primary/30 text-primary-foreground" : "bg-white/5 border border-border text-foreground"
              )}>
                <div dangerouslySetContent={{ __html: msg.bodyHtml || msg.body.replace(/\n/g, '<br/>') }} className="prose prose-invert prose-sm max-w-none prose-p:leading-snug" />
              </div>
            </div>
          ))}
        </div>
        
        <div className="p-4 border-t border-border/50 bg-card">
          <div className="relative">
            <Textarea 
              value={replyBody}
              onChange={e => setReplyBody(e.target.value)}
              placeholder="Compose reply..."
              className="min-h-[100px] resize-none pb-12 bg-background/50 focus-visible:ring-primary font-sans text-sm"
            />
            <div className="absolute bottom-2 right-2 flex items-center gap-2">
              <Button 
                onClick={handleReply} 
                disabled={replyMutation.isPending || !replyBody.trim()}
                className="gap-2"
              >
                <Send className="w-4 h-4" />
                TRANSMIT
              </Button>
            </div>
          </div>
          {threadDetail.suggestedReply && !replyBody && (
            <div className="mt-2 text-xs font-mono text-muted-foreground flex items-center gap-2 cursor-pointer hover:text-primary transition-colors" onClick={() => setReplyBody(threadDetail.suggestedReply || '')}>
              <AlertCircle className="w-3 h-3 text-primary" /> Suggested: {threadDetail.suggestedReply.substring(0, 50)}...
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
