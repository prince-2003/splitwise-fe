
import { Navigate, Outlet } from 'react-router-dom';

import { UseUserStore } from '@/utils/store';

const ProtectedRoute = () => {
  
  const {user} = UseUserStore();

  if (!user) {
    return <Navigate to="/" />;
  }

  return <Outlet />;
};

export default ProtectedRoute;