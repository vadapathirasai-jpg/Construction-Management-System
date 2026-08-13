package com.cms.service;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import com.cms.entity.DailyReport;
import com.cms.entity.Material;
import com.cms.repository.DailyReportRepository;
import com.cms.repository.MaterialRepository;
import com.cms.repository.ProjectRepository;

@Service
public class DailyReportService {

    @Autowired
    private DailyReportRepository dailyReportRepository;

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private MaterialRepository materialRepository;

    @Autowired
    private ProjectAssignmentService projectAssignmentService;

    public DailyReport saveDailyReport(DailyReport report) {
        String projectId = report.getProjectId();
        if (projectId == null || projectId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project ID is required.");
        }
        if (!projectRepository.existsById(projectId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (!projectAssignmentService.canUserAccessProject(email, projectId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        // Deduct material inventory for this project in real-time
        deductProjectMaterials(projectId, report);

        report.setId(generateDailyReportId());
        return dailyReportRepository.save(report);
    }

    public List<DailyReport> getAllDailyReports() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<DailyReport> reports = dailyReportRepository.findAll();

        if (isAdmin) {
            return reports;
        }

        return reports.stream()
                .filter(r -> r.getProjectId() != null && projectAssignmentService.canUserAccessProject(email, r.getProjectId()))
                .collect(Collectors.toList());
    }

    public DailyReport getDailyReportById(String id) {
        DailyReport report = dailyReportRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Daily report not found."));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (report.getProjectId() != null && !projectAssignmentService.canUserAccessProject(email, report.getProjectId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        return report;
    }

    public DailyReport updateDailyReport(DailyReport report) {
        if (report.getId() == null || !dailyReportRepository.existsById(report.getId())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Daily report not found.");
        }
        String projectId = report.getProjectId();
        if (projectId == null || projectId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project ID is required.");
        }
        if (!projectRepository.existsById(projectId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (!projectAssignmentService.canUserAccessProject(email, projectId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }
        return dailyReportRepository.save(report);
    }

    public void deleteDailyReport(String id) {
        DailyReport report = dailyReportRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Daily report not found."));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (report.getProjectId() != null && !projectAssignmentService.canUserAccessProject(email, report.getProjectId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        dailyReportRepository.delete(report);
    }

    private void deductProjectMaterials(String projectId, DailyReport report) {
        if (report.getCement() <= 0 && report.getSand() <= 0) {
            return;
        }

        List<Material> projectMaterials = materialRepository.findByProjectId(projectId);
        if (projectMaterials == null || projectMaterials.isEmpty()) {
            return;
        }

        boolean cementDeducted = false;
        boolean sandDeducted = false;

        for (Material material : projectMaterials) {
            String name = material.getName() != null ? material.getName().toLowerCase() : "";
            String category = material.getCategory() != null ? material.getCategory().toLowerCase() : "";

            if (!cementDeducted && report.getCement() > 0 && (name.contains("cement") || category.contains("cement"))) {
                double remaining = Math.max(0.0, material.getQuantity() - report.getCement());
                material.setQuantity(remaining);
                normalizeMaterialStatus(material);
                materialRepository.save(material);
                cementDeducted = true;
            } else if (!sandDeducted && report.getSand() > 0 && (name.contains("sand") || category.contains("sand") || category.contains("aggregate"))) {
                double remaining = Math.max(0.0, material.getQuantity() - report.getSand());
                material.setQuantity(remaining);
                normalizeMaterialStatus(material);
                materialRepository.save(material);
                sandDeducted = true;
            }
        }
    }

    private void normalizeMaterialStatus(Material material) {
        if (material.getQuantity() == 0) {
            material.setStatus("Out of Stock");
        } else if (material.getQuantity() < 20) {
            material.setStatus("Low Stock");
        } else {
            material.setStatus("Available");
        }
    }

    private String generateDailyReportId() {
        String id;
        do {
            id = "DR-" + java.util.UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        } while (dailyReportRepository.existsById(id));
        return id;
    }
}
