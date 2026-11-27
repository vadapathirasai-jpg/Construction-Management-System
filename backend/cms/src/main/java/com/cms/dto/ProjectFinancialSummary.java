package com.cms.dto;

import java.math.BigDecimal;

public class ProjectFinancialSummary {
    private String projectId;
    private String projectName;
    private BigDecimal budget;
    private BigDecimal totalExpenses;
    private BigDecimal remainingBudget;

    public ProjectFinancialSummary() {
    }

    public ProjectFinancialSummary(String projectId, String projectName, BigDecimal budget,
                                   BigDecimal totalExpenses, BigDecimal remainingBudget) {
        this.projectId = projectId;
        this.projectName = projectName;
        this.budget = budget;
        this.totalExpenses = totalExpenses;
        this.remainingBudget = remainingBudget;
    }

    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }

    public String getProjectName() { return projectName; }
    public void setProjectName(String projectName) { this.projectName = projectName; }

    public BigDecimal getBudget() { return budget; }
    public void setBudget(BigDecimal budget) { this.budget = budget; }

    public BigDecimal getTotalExpenses() { return totalExpenses; }
    public void setTotalExpenses(BigDecimal totalExpenses) { this.totalExpenses = totalExpenses; }

    public BigDecimal getRemainingBudget() { return remainingBudget; }
    public void setRemainingBudget(BigDecimal remainingBudget) { this.remainingBudget = remainingBudget; }
}
