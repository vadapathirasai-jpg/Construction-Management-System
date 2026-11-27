package com.cms.service;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.math.BigDecimal;
import java.time.LocalDate;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.cms.entity.Material;
import com.cms.entity.Project;
import com.cms.dto.BudgetGapEstimate;
import com.cms.repository.MaterialRepository;
import com.cms.repository.ProjectRepository;

@Service
public class MaterialService {

    @Autowired
    private MaterialRepository materialRepository;

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private ProjectAssignmentService projectAssignmentService;

    public Material saveMaterial(Material material){
        material.setId(generateMaterialId());
        Project validatedProject = validateProject(material.getProject());
        material.setProject(validatedProject);

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (!projectAssignmentService.canUserAccessProject(email, validatedProject.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        normalizeMaterial(material);

        return materialRepository.save(material);
    }

    public List<Material> getAllMaterials() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));

        List<Material> materials = materialRepository.findAll();

        if (isAdmin) {
            return materials;
        }

        return materials.stream()
                .filter(m -> m.getProject() != null && projectAssignmentService.canUserAccessProject(email, m.getProject().getId()))
                .collect(Collectors.toList());
    }

    public Material getMaterialById(String id) {
        Material material = materialRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Material not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (material.getProject() != null && !projectAssignmentService.canUserAccessProject(email, material.getProject().getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        return material;
    }

    public Material updateMaterial(String id, Material updated) {

        Material material = materialRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Material not found"));

        BigDecimal newCost = updated.getCost();

        material.setName(updated.getName());
        material.setCategory(updated.getCategory());
        material.setQuantity(updated.getQuantity());
        material.setUnit(updated.getUnit());
        material.setSupplier(updated.getSupplier());
        material.setCost(newCost);

        Project validatedProject = validateProject(updated.getProject());

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (!projectAssignmentService.canUserAccessProject(email, validatedProject.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        material.setProject(validatedProject);
        normalizeMaterial(material);

        return materialRepository.save(material);
    }

    public void deleteMaterial(String id) {
        Material material = materialRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Material not found"));

        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        if (material.getProject() != null && !projectAssignmentService.canUserAccessProject(email, material.getProject().getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You are not assigned to this project.");
        }

        materialRepository.delete(material);
    }
    
    private Project validateProject(Project project) {
        if (project == null || project.getId() == null || project.getId().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Assigned project not found.");
        }
        return projectRepository.findById(project.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Assigned project not found."));
    }

    private void normalizeMaterial(Material material){
        if(material.getQuantity()==0){
            material.setStatus("Out of Stock");
        }
        else if(material.getQuantity()<20){
            material.setStatus("Low Stock");
        }
        else{
            material.setStatus("Available");
        }
    }
    
    private String generateMaterialId() {
        String id;
        do {
            id = "MAT-" +UUID.randomUUID().toString().substring(0,8).toUpperCase();
        } 
        while(materialRepository.existsById(id));

        return id;
    }

    public Integer computeAnnualPriceTrendPercent(String materialId) {
        return null;
    }

    public BudgetGapEstimate estimateInflationGap(String materialId, double remainingQuantityNeeded, LocalDate projectEndDate) {
        return null;
    }
    
}
