import { Routes, Route } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import WeeklySchedulePage from './pages/WeeklySchedulePage';
import NotFoundPage from './pages/NotFoundPage';
import TasksPage from './pages/TasksPage';
import SpecialistsPage from './pages/SpecialistsPage';
import RequireRole from './components/RequireRole';
import DocumentsPage from './pages/DocumentsPage';
import StatisticsPage from './pages/StatisticsPage';
import ObservationsPage from './pages/ObservationsPage';
import AiSummaryPage from './pages/AiSummaryPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/schedule" element={<WeeklySchedulePage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route element={<RequireRole allow={['parent']} />}>
          <Route path="/specialists" element={<SpecialistsPage />} />
        </Route>
        <Route element={<RequireRole allow={['parent', 'specialist']} />}>
          <Route path="/observations" element={<ObservationsPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="/ai-summary" element={<AiSummaryPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
