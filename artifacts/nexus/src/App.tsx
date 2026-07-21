import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { queryClient } from '@/lib/queryClient';
import Login from '@/pages/login';
import Dashboard from '@/pages/dashboard';
import Inbox from '@/pages/inbox';
import WhatsApp from '@/pages/whatsapp';
import Calls from '@/pages/calls';
import Meetings from '@/pages/meetings';
import Projects from '@/pages/projects';
import Automations from '@/pages/automations';
import Connections from '@/pages/connections';
import Policies from '@/pages/policies';
import Audit from '@/pages/audit';
import Executions from '@/pages/executions';
import ExecutionDetail from '@/pages/executions-detail';

function Router() {
  return (
    <Switch>
      <Route path="/login" component={Login} />
      <Route path="/" component={Dashboard} />
      <Route path="/inbox" component={Inbox} />
      <Route path="/whatsapp" component={WhatsApp} />
      <Route path="/calls" component={Calls} />
      <Route path="/meetings" component={Meetings} />
      <Route path="/projects" component={Projects} />
      <Route path="/automations" component={Automations} />
      <Route path="/connections" component={Connections} />
      <Route path="/policies" component={Policies} />
      <Route path="/audit" component={Audit} />
      <Route path="/executions" component={Executions} />
      <Route path="/executions/:id" component={ExecutionDetail} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
