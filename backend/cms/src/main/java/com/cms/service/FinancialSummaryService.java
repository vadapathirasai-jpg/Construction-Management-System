package com.cms.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import com.cms.dto.ProjectFinancialSummary;
import com.cms.entity.Expense;
import com.cms.entity.Project;
import com.cms.repository.ExpenseRepository;
import com.cms.repository.ProjectRepository;

@Service
public class FinancialSummaryService {

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private ExpenseRepository expenseRepository;

    @Autowired
    private ProjectAssignmentService projectAssignmentService;

    public List<ProjectFinancialSummary> getDashboardSummary() {
        String email = SecurityContextHolder.getContext().getAuthentication().getName();
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        boolean isAdmin = auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ADMIN"));
        
        List<Project> projects = projectRepository.findAll();
        List<ProjectFinancialSummary> summaries = new ArrayList<>();
        
        for (Project project : projects) {
            if (isAdmin || projectAssignmentService.canUserAccessProject(email, project.getId())) {
                summaries.add(calculateSummaryForProject(project));
            }
        }
        return summaries;
    }

    private ProjectFinancialSummary calculateSummaryForProject(Project project) {
        List<Expense> expenses = expenseRepository.findByProjectId(project.getId());

        BigDecimal budget = project.getBudget() != null ? project.getBudget() : BigDecimal.ZERO;
        
        BigDecimal totalExpenses = BigDecimal.ZERO;
        for (Expense e : expenses) {
            if (e.getAmount() != null && !"Rejected".equalsIgnoreCase(e.getApproval())) {
                totalExpenses = totalExpenses.add(e.getAmount());
            }
        }

        BigDecimal remainingBudget = budget.subtract(totalExpenses);

        return new ProjectFinancialSummary(
            project.getId(),
            project.getName(),
            budget,
            totalExpenses,
            remainingBudget
        );
    }
}
