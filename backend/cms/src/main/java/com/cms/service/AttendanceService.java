package com.cms.service;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.Map;
import java.util.HashMap;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.cms.entity.Attendance;
import com.cms.repository.AttendanceRepository;
import com.cms.service.ProjectAssignmentService;

@Service
public class AttendanceService {

    @Autowired
    private AttendanceRepository attendanceRepository;

    @Autowired
    private ProjectAssignmentService projectAssignmentService;

    public Attendance saveAttendance(Attendance attendance) {
        validateAttendance(attendance);

        if (attendance.getProject() != null && !attendance.getProject().isBlank()) {
            String email = SecurityContextHolder.getContext().getAuthentication().getName();
            if (!projectAssignmentService.canUserAccessProject(email, attendance.getProject())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
            }
        }

        if (attendanceRepository.existsByWorkerIdAndDate(attendance.getWorkerId(), attendance.getDate())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, 
                "Attendance record already exists for worker " + attendance.getWorkerId() + " on " + attendance.getDate());
        }

        attendance.setAttendanceId(generateAttendanceId());
        return attendanceRepository.save(attendance);
    }

    public Attendance saveOrUpdate(Attendance attendance) {
        validateAttendance(attendance);

        if (attendance.getProject() != null && !attendance.getProject().isBlank()) {
            String email = SecurityContextHolder.getContext().getAuthentication().getName();
            if (!projectAssignmentService.canUserAccessProject(email, attendance.getProject())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
            }
        }

        java.util.Optional<Attendance> existingOpt = attendanceRepository.findByWorkerIdAndDate(attendance.getWorkerId(), attendance.getDate());
        if (existingOpt.isPresent()) {
            Attendance existing = existingOpt.get();
            existing.setStatus(attendance.getStatus());
            existing.setRemarks(attendance.getRemarks());
            existing.setWorkerName(attendance.getWorkerName());
            existing.setProject(attendance.getProject());
            return attendanceRepository.save(existing);
        } else {
            attendance.setAttendanceId(generateAttendanceId());
            return attendanceRepository.save(attendance);
        }
    }

    public List<Attendance> saveOrUpdateBatch(List<Attendance> attendances) {
        List<Attendance> savedList = new java.util.ArrayList<>();
        if (attendances != null) {
            for (Attendance att : attendances) {
                savedList.add(saveOrUpdate(att));
            }
        }
        return savedList;
    }

    public List<Attendance> getAllAttendance() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Attendance> list = attendanceRepository.findAll();

        if (isAdmin) {
            return list;
        }

        return list.stream()
                .filter(a -> a.getProject() != null && projectAssignmentService.canUserAccessProject(email, a.getProject()))
                .collect(Collectors.toList());
    }

    public Attendance getAttendanceById(String id) {
        Attendance attendance = attendanceRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Attendance record not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (attendance.getProject() != null && !projectAssignmentService.canUserAccessProject(email, attendance.getProject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        return attendance;
    }

    public Attendance updateAttendance(String id, Attendance updated) {
        Attendance existing = attendanceRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Attendance record not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (existing.getProject() != null && !projectAssignmentService.canUserAccessProject(email, existing.getProject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        validateAttendance(updated);

        if (updated.getProject() != null && !updated.getProject().isBlank()) {
            if (!projectAssignmentService.canUserAccessProject(email, updated.getProject())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
            }
        }

        // Check if unique constraint is violated by changing workerId or date
        attendanceRepository.findByWorkerIdAndDate(updated.getWorkerId(), updated.getDate())
            .ifPresent(conflicting -> {
                if (!conflicting.getAttendanceId().equals(id)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, 
                        "Attendance record already exists for worker " + updated.getWorkerId() + " on " + updated.getDate());
                }
            });

        existing.setWorkerId(updated.getWorkerId());
        existing.setWorkerName(updated.getWorkerName());
        existing.setProject(updated.getProject());
        existing.setDate(updated.getDate());
        existing.setStatus(updated.getStatus());
        existing.setRemarks(updated.getRemarks());

        return attendanceRepository.save(existing);
    }

    public void deleteAttendance(String id) {
        Attendance existing = attendanceRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Attendance record not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (existing.getProject() != null && !projectAssignmentService.canUserAccessProject(email, existing.getProject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        attendanceRepository.delete(existing);
    }

    public List<Attendance> getAttendanceByDate(LocalDate date) {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Attendance> list = attendanceRepository.findByDate(date);
        if (isAdmin) {
            return list;
        }

        return list.stream()
                .filter(a -> a.getProject() != null && projectAssignmentService.canUserAccessProject(email, a.getProject()))
                .collect(Collectors.toList());
    }

    public List<Attendance> getAttendanceByDateRange(LocalDate startDate, LocalDate endDate, String project) {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Attendance> list;
        if (project != null && !project.isBlank()) {
            if (!isAdmin && !projectAssignmentService.canUserAccessProject(email, project)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
            }
            list = attendanceRepository.findByProjectAndDateBetween(project, startDate, endDate);
        } else {
            list = attendanceRepository.findByDateBetween(startDate, endDate);
        }

        if (isAdmin) {
            return list;
        }

        return list.stream()
                .filter(a -> a.getProject() != null && projectAssignmentService.canUserAccessProject(email, a.getProject()))
                .collect(Collectors.toList());
    }

    public List<Attendance> getAttendanceByProject(String project) {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (!projectAssignmentService.canUserAccessProject(email, project)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }
        return attendanceRepository.findByProject(project);
    }

    public List<Attendance> getAttendanceByWorkerId(String workerId) {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Attendance> list = attendanceRepository.findByWorkerId(workerId);
        if (isAdmin) {
            return list;
        }

        return list.stream()
                .filter(a -> a.getProject() != null && projectAssignmentService.canUserAccessProject(email, a.getProject()))
                .collect(Collectors.toList());
    }

    public List<Attendance> getAttendanceByStatus(String status) {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Attendance> list = attendanceRepository.findByStatus(status);
        if (isAdmin) {
            return list;
        }

        return list.stream()
                .filter(a -> a.getProject() != null && projectAssignmentService.canUserAccessProject(email, a.getProject()))
                .collect(Collectors.toList());
    }

    public Map<String, Object> getTodayStats() {
        LocalDate today = LocalDate.now();
        long present = attendanceRepository.countByDateAndStatus(today, "Present");
        long absent = attendanceRepository.countByDateAndStatus(today, "Absent");
        long halfDay = attendanceRepository.countByDateAndStatus(today, "Half Day");
        long total = attendanceRepository.countByDate(today);

        double percentage = 0.0;
        if (total > 0) {
            double effectivePresent = present + (0.5 * halfDay);
            double calculated = (effectivePresent / total) * 100.0;
            percentage = Math.round(calculated * 100.0) / 100.0;
        }

        Map<String, Object> stats = new HashMap<>();
        stats.put("date", today);
        stats.put("totalPresent", present);
        stats.put("totalAbsent", absent);
        stats.put("totalHalfDay", halfDay);
        stats.put("totalWorkers", total);
        stats.put("attendancePercentage", percentage);

        return stats;
    }

    private void validateAttendance(Attendance attendance) {
        if (attendance.getWorkerId() == null || attendance.getWorkerId().trim().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Worker ID cannot be empty");
        }
        if (attendance.getDate() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date cannot be null");
        }
        if (attendance.getStatus() == null || attendance.getStatus().trim().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Status cannot be empty");
        }

        String status = attendance.getStatus().trim();
        if (!"Present".equalsIgnoreCase(status) && 
            !"Absent".equalsIgnoreCase(status) && 
            !"Half Day".equalsIgnoreCase(status)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, 
                "Status must only be one of: Present, Absent, Half Day");
        }
        // Normalize status casing to match requirements exactly (Present, Absent, Half Day)
        if ("Present".equalsIgnoreCase(status)) {
            attendance.setStatus("Present");
        } else if ("Absent".equalsIgnoreCase(status)) {
            attendance.setStatus("Absent");
        } else if ("Half Day".equalsIgnoreCase(status)) {
            attendance.setStatus("Half Day");
        }
    }

    private String generateAttendanceId() {
        String id;
        do {
            id = "ATT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        } while (attendanceRepository.existsById(id));
        return id;
    }
}
