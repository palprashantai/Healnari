import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/apiClient.js';
import { hasStaffPermission } from '../../lib/staffRbac.js';

const StaffScopeContext = createContext(null);
const ACTIVE_TEAM_STORAGE_KEY = 'healnari_staff_active_doctor_id';

export function StaffScopeProvider({ children }) {
  const queryClient = useQueryClient();
  const [selectedDoctorId, setSelectedDoctorId] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_TEAM_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const membershipsQuery = useQuery({
    queryKey: ['staff-memberships'],
    queryFn: () => apiFetch('/staff/me/memberships'),
  });

  const hrmsQuery = useQuery({
    queryKey: ['staff-self-hrms'],
    queryFn: () => apiFetch('/staff/me/hrms'),
  });

  const teams = membershipsQuery.data || [];

  useEffect(() => {
    if (!teams.length) return;
    const stillValid = teams.some((t) => t.doctor_id === selectedDoctorId);
    if (!stillValid) {
      const nextId = teams[0].doctor_id;
      setSelectedDoctorId(nextId);
      try {
        localStorage.setItem(ACTIVE_TEAM_STORAGE_KEY, nextId);
      } catch {}
    }
  }, [teams, selectedDoctorId]);

  const switchTeam = (doctorId) => {
    setSelectedDoctorId(doctorId);
    try {
      localStorage.setItem(ACTIVE_TEAM_STORAGE_KEY, doctorId);
    } catch {}
  };

  const activeTeam = useMemo(
    () => teams.find((t) => t.doctor_id === selectedDoctorId) || teams[0] || null,
    [teams, selectedDoctorId],
  );

  const activeHrms = useMemo(() => {
    if (!activeTeam) return null;
    return (hrmsQuery.data || []).find((h) => h.doctorId === activeTeam.doctor_id) || null;
  }, [hrmsQuery.data, activeTeam]);

  const can = (moduleKey, actionKey = 'view') =>
    hasStaffPermission(activeTeam, moduleKey, actionKey);

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff-memberships'] }),
      queryClient.invalidateQueries({ queryKey: ['staff-self-hrms'] }),
    ]);
  };

  return (
    <StaffScopeContext.Provider
      value={{
        teams,
        activeTeam,
        activeHrms,
        switchTeam,
        can,
        isLoading: membershipsQuery.isLoading,
        isError: membershipsQuery.isError,
        refetch: membershipsQuery.refetch,
        refreshAll,
      }}
    >
      {children}
    </StaffScopeContext.Provider>
  );
}

export function useStaffScope() {
  return useContext(StaffScopeContext);
}
