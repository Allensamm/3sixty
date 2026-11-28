package handler

import (
	"github.com/Allensamm/3sixty/collector/leads"
	"net/http"
)

func Handler(w http.ResponseWriter, r *http.Request) { leads.Collect(w, r) }
