package handler

import (
	"github.com/Allensamm/3sixty/collector/leads"
	"net/http"
)

func CareerOutreach(w http.ResponseWriter, r *http.Request) { leads.Outreach(w, r) }
