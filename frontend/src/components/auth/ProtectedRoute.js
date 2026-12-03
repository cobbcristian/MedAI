import React from 'react';
import { Navigate } from 'react-router-dom';
import { CircularProgress, Box } from '@mui/material';
import { useAuth } from '../../context/AuthContext';

const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <Box
        display="flex"
        justifyContent="center"
        alignItems="center"
        minHeight="100vh"
      >
        <CircularProgress />
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // If allowedRoles is specified, check if user has the required role
  const role = (user?.role || '').toLowerCase();
  if (allowedRoles.length > 0 && user && !allowedRoles.map(r => r.toLowerCase()).includes(role)) {
    if (role === 'patient') return <Navigate to="/patient-dashboard" replace />;
    if (role === 'doctor') return <Navigate to="/provider-dashboard" replace />;
    if (role === 'admin') return <Navigate to="/admin-billing" replace />;
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

export default ProtectedRoute; 