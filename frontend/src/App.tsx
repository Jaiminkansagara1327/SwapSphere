import { Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./app/page";
import AuthPage from "./app/auth/page";
import DashboardPage from "./app/dashboard/page";
import NewItemPage from "./app/items/new/page";
import ItemDetailPage from "./app/items/[id]/page";
import SwapsPage from "./app/swaps/page";
import SwapDetailPage from "./app/swaps/[id]/page";
import AdminPage from "./app/admin/page";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/items/new" element={<NewItemPage />} />
      <Route path="/items/:id" element={<ItemDetailPage />} />
      <Route path="/swaps" element={<SwapsPage />} />
      <Route path="/swaps/:id" element={<SwapDetailPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
