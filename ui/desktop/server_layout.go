package desktop

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Daniel-Ric/CraftBox/internal/serverart"
	"github.com/Daniel-Ric/CraftBox/utils/auth"
	"github.com/google/uuid"
	"github.com/sandertv/gophertunnel/minecraft/service"
)

type layoutEnvironment struct{ ServiceURI string }

func (*layoutEnvironment) ServiceName() string { return "layout" }

type layoutText struct{ Value string }
type layoutImage struct{ Full, Half, Quarter struct{ URL string } }

func (i layoutImage) image() string {
	for _, raw := range []string{i.Half.URL, i.Full.URL, i.Quarter.URL} {
		if local := serverart.Local(raw); local != "" {
			return local
		}
	}
	return ""
}

type layoutExperience struct {
	ExperienceID, CreatorName, Mode string
	Title, Description              layoutText
	LinksTo                         struct{ ID, Type string }
	Listing                         struct {
		DisplayImage layoutImage
		Motd         layoutText
	}
	FeaturedDisplayImage, BackgroundImage, LogoImage, Banner layoutImage
	Motds                                                    []layoutText
	News                                                     struct{ Title, Description layoutText }
	Activities                                               []struct {
		Title, Subtitle, Description layoutText
		Image                        layoutImage
	}
}

type layoutDocument struct {
	Result struct {
		LayoutStructure struct {
			Body struct {
				Fabs []struct {
					Experience, ExperiencePdp layoutExperience
					PagedExperiences          struct{ Experiences []layoutExperience }
					PageableTiles             struct{ Tiles []layoutExperience }
				}
			}
		}
	}
}

type ServerCard struct {
	Name        string `json:"name"`
	Creator     string `json:"creator"`
	Description string `json:"description"`
	Image       string `json:"image"`
	Background  string `json:"background"`
	Logo        string `json:"logo"`
	Motd        string `json:"motd"`
	Layout      string `json:"layout"`
	Spotlight   bool   `json:"spotlight,omitempty"`
}
type ServerActivity struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Image       string `json:"image"`
}
type ServerPage struct {
	ServerCard
	News       ServerActivity   `json:"news"`
	Activities []ServerActivity `json:"activities,omitempty"`
}

func (a *App) serverLayout(id string) (layoutDocument, error) {
	var doc layoutDocument
	account := auth.Auth.Account()
	if account == nil {
		return doc, errors.New("Sign in with your Microsoft account")
	}
	ctx, cancel := context.WithTimeout(a.ctx, 20*time.Second)
	defer cancel()
	d, err := service.Default(ctx)
	if err != nil {
		return doc, err
	}
	var env layoutEnvironment
	if err = d.Environment(&env); err != nil {
		return doc, err
	}
	u, err := url.Parse(env.ServiceURI)
	if err != nil || u.Scheme != "https" || u.User != nil || !strings.HasSuffix(u.Host, ".minecraft-services.net") {
		return doc, errors.New("Invalid Minecraft layout service")
	}
	token, err := account.MCToken(ctx)
	if err != nil {
		return doc, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.JoinPath("api/v1.0/layout", id).String(), strings.NewReader("{}"))
	if err != nil {
		return doc, err
	}
	token.SetAuthHeader(req)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept-Language", "en-US")
	client := http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return doc, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return doc, errors.New("Minecraft layout unavailable")
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&doc)
	if auth.Auth.Account() != account {
		return layoutDocument{}, errors.New("Account changed")
	}
	return doc, err
}

func (c *ServerCard) merge(e layoutExperience) {
	c.Name = cmp.Or(e.Title.Value, c.Name)
	c.Creator = cmp.Or(e.CreatorName, c.Creator)
	c.Description = cmp.Or(e.Description.Value, c.Description)
	c.Background = cmp.Or(e.BackgroundImage.image(), c.Background)
	c.Logo = cmp.Or(e.LogoImage.image(), c.Logo)
	c.Image = cmp.Or(e.Listing.DisplayImage.image(), c.Image, e.FeaturedDisplayImage.image())
	c.Motd = cmp.Or(e.Listing.Motd.Value, c.Motd)
	if c.Motd == "" && len(e.Motds) > 0 {
		c.Motd = e.Motds[0].Value
	}
	if e.LinksTo.Type == "layout" {
		c.Layout = e.LinksTo.ID
	}
}

func (d layoutDocument) cards() map[string]ServerCard {
	cards := map[string]ServerCard{}
	for _, f := range d.Result.LayoutStructure.Body.Fabs {
		add := func(e layoutExperience, spot bool) {
			id, err := uuid.Parse(e.ExperienceID)
			if err != nil || id == uuid.Nil || (e.Mode != "" && e.Mode != "Public") {
				return
			}
			c := cards[id.String()]
			c.merge(e)
			c.Spotlight = c.Spotlight || spot
			cards[id.String()] = c
		}
		add(f.Experience, true)
		for _, e := range f.PageableTiles.Tiles {
			add(e, false)
		}
		for _, e := range f.PagedExperiences.Experiences {
			add(e, false)
		}
	}
	return cards
}

func (a *App) GetServerDirectory() (map[string]ServerCard, error) {
	d, err := a.serverLayout("ServerTab")
	if err != nil {
		return nil, err
	}
	return d.cards(), nil
}

func (a *App) GetServerPage(experienceID, link string) (ServerPage, error) {
	id, err := uuid.Parse(experienceID)
	key, decodeErr := url.PathUnescape(link)
	if err != nil || decodeErr != nil || len(key) > 1024 || !strings.HasPrefix(key, "mcd_experiencepdp_"+id.String()+"_") || strings.ContainsAny(key, "/\\?#%") {
		return ServerPage{}, errors.New("Invalid experience layout")
	}
	d, err := a.serverLayout(key)
	if err != nil {
		return ServerPage{}, err
	}
	for _, f := range d.Result.LayoutStructure.Body.Fabs {
		e := f.ExperiencePdp
		if !strings.EqualFold(e.ExperienceID, id.String()) {
			continue
		}
		var page ServerPage
		page.merge(e)
		page.News = ServerActivity{e.News.Title.Value, e.News.Description.Value, e.Banner.image()}
		for _, game := range e.Activities {
			if game.Title.Value != "" {
				page.Activities = append(page.Activities, ServerActivity{game.Title.Value, game.Description.Value, game.Image.image()})
			}
		}
		return page, nil
	}
	return ServerPage{}, errors.New("Experience layout unavailable")
}
