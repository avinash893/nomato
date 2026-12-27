import { Navigate, Outlet } from "react-router-dom";
import { useAppData } from "../context/AppContext";

const PublicRoute = () => {
  const { loading, isAuth, user } = useAppData();
  if (loading) return null;

  if (isAuth) {
    if (!user?.role) return <Navigate to="/select-role" replace />;
    if (user.role === "seller") return <Navigate to="/restaurant" replace />;
    if (user.role === "rider") return <Navigate to="/rider" replace />;
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

export default PublicRoute;
